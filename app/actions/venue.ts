"use server";
// app/actions/venue.ts — Enterprise Venue Engine (Postgres-backed)

import { revalidatePath } from "next/cache";
import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dbAtomic } from "@/db/client";
import { auditLog, bookings, users, venues } from "@/db/schema";
import { createVenue as repoCreateVenue } from "@/db/repo/venues";
import { dispatchNotification } from "@/db/repo/notifications";
import { enhanceVenueListing } from "@/lib/groq";
import { makeSlug } from "@/lib/utils";
import { isAllowedImageUrl } from "@/lib/cover";
import { requireAuth, requireAdmin } from "@/lib/auth";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { getUserById } from "@/db/repo/users";
import { isVenueClaimable } from "@/lib/venueClaim";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";
import { isVenuePriceUnitCompatible } from "@/lib/venuePricing";
import { getSupabaseServer } from "@/lib/supabase/server";
// adminAuth is no longer used — Supabase Auth replaces it. See lib/auth.ts.
import { pingWebSubHub } from "@/lib/rankEngine";
import { generateId } from "@/lib/id";
import type { ActionResult } from "@/types";
import { z } from "zod";
import { Schemas } from "@/lib/validation";

const VenueSchema = z.object({
  propertyName:      z.string().trim().min(5,  "Property name must be at least 5 characters"),
  description:       z.string().trim().min(20, "Please add a short description (20+ characters)"),
  category:          z.enum(["Banquet Hall", "Farmhouse", "Resort", "Conference Room", "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other"]),
  listingType:       z.enum(["Venue", "Stay"]),
  location:          z.string().trim().min(5,  "Please enter a street address"),
  city:              z.string().trim().min(2,  "City is required"),
  state:             z.string().trim().min(2,  "State is required"),
  pincode:           z.string().trim().regex(/^\d{6}$/, "Invalid pincode — must be 6 digits"),
  // numeric(12,2) is the persistent price column: reject overflow before SQL.
  price:             z.coerce.number().finite().min(500, "Price must be at least ₹500").max(9_999_999_999.99),
  priceUnit:         z.enum(["per_day", "per_night", "per_event"]).default("per_event"),
  advancePercentage: z.coerce.number().int().min(1).max(100).default(20),
  minGuestCapacity:  z.coerce.number().int().min(1).max(100_000).default(1),
  maxGuestCapacity:  z.coerce.number().int().min(1, "Maximum capacity is required").max(100_000),
  amenities:         z.array(z.string().trim().max(60)).max(30).default([]),
  ownerUid:          z.string().trim().min(1,  "Owner UID missing"),
  ownerEmail:        z.string().trim().email("Invalid email address").optional().or(z.literal("")),
  ownerName:         z.string().trim().min(1,  "Owner name missing"),
  ownerPhone:        Schemas.phoneIndia,
  upiId:             Schemas.upiId,
}).superRefine((value, context) => {
  if (!isVenuePriceUnitCompatible(value.listingType, value.priceUnit)) {
    context.addIssue({
      code: "custom",
      path: ["priceUnit"],
      message: "Choose a billing unit that matches the listing type.",
    });
  }
  if (value.maxGuestCapacity < value.minGuestCapacity) {
    context.addIssue({
      code: "custom",
      path: ["maxGuestCapacity"],
      message: "Maximum capacity must be greater than or equal to minimum capacity.",
    });
  }
});

/**
 * Supabase app_metadata.role is the authoritative host/admin role. Mirror it
 * to public.users only after the Auth admin API succeeds; never overwrite an
 * existing admin role or trust a client-provided role value.
 *
 * This must complete before a venue is created or claimed. A failed Auth or
 * profile mirror update blocks the inventory mutation so the listing cannot
 * become inaccessible to its intended host.
 */
async function markHost(uid: string): Promise<boolean> {
  try {
    const supabase = getSupabaseServer();
    const { data, error } = await supabase.auth.admin.getUserById(uid);
    if (error || !data.user) {
      throw new Error(error?.message ?? "Supabase user was not found for host promotion.");
    }

    const currentMetadata = (data.user.app_metadata ?? {}) as Record<string, unknown>;
    const isAdmin = currentMetadata.role === "admin";
    if (!isAdmin && currentMetadata.role !== "host") {
      const { role: _oldRole, ...preservedMetadata } = currentMetadata;
      const { error: updateError } = await supabase.auth.admin.updateUserById(uid, {
        app_metadata: { ...preservedMetadata, role: "host" },
      });
      if (updateError) throw new Error(updateError.message);
    }

    const db = getDb();
    const updated = await db
      .update(users)
      .set({ isHost: true, isAdmin, role: isAdmin ? "admin" : "host" })
      .where(eq(users.id, uid))
      .returning({ id: users.id });
    if (updated.length === 0) {
      throw new Error("Host role was updated in Auth but no matching public.users row exists.");
    }
    return true;
  } catch (err) {
    const candidate = err as { code?: unknown; cause?: { code?: unknown } };
    const rawCode = candidate?.code ?? candidate?.cause?.code;
    const code = typeof rawCode === "string" && /^[0-9A-Z_]{1,16}$/.test(rawCode)
      ? rawCode
      : undefined;
    console.error("[Venue Engine] Supabase host-role synchronization failed.", {
      errorName: err instanceof Error ? err.name : "UnknownError",
      ...(code ? { code } : {}),
    });
    return false;
  }
}

// Shared provider allowlist is used by venue creation, claims and host gallery updates.
function isSafeHttpsUrl(value: string | null | undefined): boolean {
  return isAllowedImageUrl(value);
}

export async function createVenue(
  formData: FormData
): Promise<ActionResult<{ venueId: string }>> {
  const caller = await requireAuth();
  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "A verified email address is required to list a venue." };
  }
  const appUser = await getUserById(caller.uid);
  if (!appUser || appUser.deletedAt || (appUser.email && appUser.email.toLowerCase() !== caller.email.toLowerCase())) {
    return { success: false, error: "Your account profile needs secure verification before it can manage listings. Contact Citiviser support." };
  }
  const amenities = formData.getAll("amenities") as string[];

  const raw = {
    propertyName:     formData.get("propertyName")?.toString()     || "",
    description:      formData.get("description")?.toString()      || "",
    category:         formData.get("category")?.toString()         || "",
    listingType:      formData.get("listingType")?.toString()      || "Venue",
    location:         formData.get("location")?.toString()         || "",
    city:             formData.get("city")?.toString()             || "",
    state:            formData.get("state")?.toString()            || "",
    pincode:          formData.get("pincode")?.toString()          || "",
    price:            formData.get("price"),
    priceUnit:        formData.get("priceUnit")?.toString() || (formData.get("listingType")?.toString() === "Stay" ? "per_night" : "per_event"),
    advancePercentage: formData.get("advancePercentage") ?? "20",
    minGuestCapacity: formData.get("minGuestCapacity") ?? "1",
    maxGuestCapacity: formData.get("maxGuestCapacity") || formData.get("capacity"),
    amenities,
    ownerUid:         formData.get("ownerUid")?.toString()         || "",
    ownerEmail:       formData.get("ownerEmail")?.toString()       || "",
    ownerName:        formData.get("ownerName")?.toString()        || "",
    ownerPhone:       formData.get("ownerPhone")?.toString()       || "",
    upiId:            formData.get("upiId")?.toString()            || "",
  };

  const parsed = VenueSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };

  const data = parsed.data;
  // SECURITY: ownerUid/ownerEmail from the form are display-only. The
  // authoritative owner is the authenticated caller — the server rejects a
  // mismatch (a signed-in host cannot create a venue owned by someone else)
  // and never stores a client-asserted UID that differs from the session.
  if (data.ownerUid !== caller.uid) {
    return { success: false, error: "Unauthorized. ownerUid must match the authenticated user." };
  }
  const ownerEmail = caller.email || data.ownerEmail;
  const coverImage = formData.get("coverImage")?.toString() || "";
  // Sufficiency gate: photo-less listings can never be booked with
  // confidence. Hosts upload before submit (unsigned Cloudinary preset).
  if (!coverImage) {
    return { success: false, error: "A cover photo is required — guests never book sight unseen." };
  }
  if (!isSafeHttpsUrl(coverImage)) {
    return { success: false, error: "Cover image must be a valid https URL." };
  }

  // poka-yoke: bounds repeated listing submissions and the associated AI cost
  // before any expensive external call. Fail closed if the limiter is unavailable.
  try {
    const createLimit = await checkRateLimit({
      key: `venue:create:${caller.uid}`,
      max: 5,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    });
    if (!createLimit.allowed) {
      return {
        success: false,
        error: createLimit.backendUnavailable
          ? "Listing submission is temporarily unavailable. Please retry shortly."
          : "You have reached the listing submission limit. Please try again later.",
      };
    }
  } catch {
    return { success: false, error: "Unable to verify submission limits right now. Please retry shortly." };
  }

  // Synchronize verified Auth metadata and the public role mirror before
  // creating inventory. Never return success for a listing its owner cannot
  // access through host-only APIs.
  if (!(await markHost(caller.uid))) {
    return {
      success: false,
      error: "Host access could not be activated safely. No listing was created; please retry or contact support.",
    };
  }

  try {
    // AI enhancement
    let aiDescription = "";
    try {
      const aiResult = await enhanceVenueListing({
        propertyName:     data.propertyName,
        category:         data.category,
        location:         data.location,
        city:             data.city,
        minGuestCapacity: data.minGuestCapacity,
        maxGuestCapacity: data.maxGuestCapacity,
        price:            data.price,
        priceUnit:        data.priceUnit,
        amenities:        data.amenities,
        description:      data.description,
      });
      aiDescription = aiResult.aiDescription ?? "";
    } catch (aiErr: any) {
      console.error("[Venue Engine] AI enhancement failed:", aiErr);
    }

    const venueId = await repoCreateVenue({
      ownerUid:          data.ownerUid,
      propertyName:      data.propertyName,
      propertyType:      data.category as any,
      address:           data.location,
      city:              data.city,
      state:             data.state,
      country:           "India",
      pincode:           data.pincode,
      price:             data.price,
      priceUnit:         data.priceUnit,
      minGuestCapacity:  data.minGuestCapacity,
      maxGuestCapacity:  data.maxGuestCapacity,
      description:       aiDescription || data.description,
      coverImage:        coverImage || undefined,
      images:            coverImage ? [coverImage] : [],
      amenities:         data.amenities,
      ownerName:         data.ownerName,
      ownerPhone:        data.ownerPhone,
      ownerEmail,
      hostUpiId:         data.upiId,
      listingType:       data.listingType,
    });

    // The role mirror was synchronized before inventory creation.
    revalidatePath("/");
    revalidatePath("/venues");
    pingWebSubHub().catch((err) => console.error("[Venue Engine] WebSub Ping Failed:", err));

    // Admin notification — look up the admin user by uid (Supabase) or
    // by email (we keep ADMIN_EMAIL in env as the source of truth and
    // resolve it to a public.users row at notification time).
    const adminEmail = process.env.ADMIN_EMAIL;
    if (adminEmail) {
      try {
        const { getUserByEmail } = await import("@/db/repo/users");
        const adminUser = await getUserByEmail(adminEmail);
        if (adminUser) {
          await dispatchNotification({
            uid:     adminUser.id,
            // A submission is pending moderation, not an approval event.
            type:    "general",
            title:   "New venue submitted for review",
            message: `${data.propertyName} in ${data.city} submitted by ${data.ownerName}.`,
            link:    "/admin",
          });
        }
      } catch (adminLookupErr: any) {
        console.warn("[Venue Engine] Could not resolve admin UID for venue-review notification:", adminLookupErr);
      }
    }

    return { success: true, data: { venueId } };
  } catch (e: unknown) {
    return {
      success: false,
      error: e instanceof Error ? e.message : "Venue submission failed.",
    };
  }
}

// ── Approve / Reject (admin) ──────────────────────────────────────────────────
export async function updateVenueStatus(
  venueId: string,
  status: "published" | "pending" | "rejected" | "inactive"
): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required." };
  }

  const id = venueId.trim();
  if (!id || id.length > 120) return { success: false, error: "Invalid venue ID." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: venues.id,
        status: venues.status,
        ownerUid: venues.ownerUid,
        verified: venues.verified,
        deletedAt: venues.deletedAt,
        price: venues.price,
        coverImage: venues.coverImage,
        images: venues.images,
      }).from(venues).where(eq(venues.id, id)).limit(1).for("update");

      const venue = rows[0];
      if (!venue || venue.deletedAt || venue.status === "deleted") return { kind: "missing" as const };
      if (venue.status === status) {
        if (status === "published" && !isVenuePubliclyBookable(venue)) {
          return { kind: "verification_required" as const };
        }
        return { kind: "unchanged" as const };
      }

      const transitions: Record<string, readonly string[]> = {
        draft: ["pending"],
        pending: ["published", "rejected"],
        published: ["inactive", "rejected"],
        rejected: ["pending"],
        inactive: ["pending"],
      };
      if (!transitions[venue.status]?.includes(status)) {
        return { kind: "invalid" as const, currentStatus: venue.status };
      }

      if (status === "published") {
        const price = Number(venue.price);
        const hasImage = Boolean(venue.coverImage) ||
          (Array.isArray(venue.images) && venue.images.some((image) => typeof image === "string" && image.trim().length > 0));
        if (!venue.ownerUid) return { kind: "unclaimed" as const };
        if (venue.verified !== true) return { kind: "verification_required" as const };
        if (!Number.isFinite(price) || price < 500) return { kind: "incomplete" as const, message: "A valid host-listed price of at least ₹500 is required." };
        if (!hasImage) return { kind: "incomplete" as const, message: "At least one listing photo is required before publication." };
      }

      if (status !== "published") {
        const active = await tx.select({ id: bookings.id }).from(bookings).where(and(
          eq(bookings.venueId, id),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        )).limit(1);
        if (active.length > 0) return { kind: "active" as const };
      }

      const [updated] = await tx.update(venues)
        .set({ status, updatedAt: new Date() })
        .where(and(eq(venues.id, id), eq(venues.status, venue.status), isNull(venues.deletedAt)))
        .returning({ id: venues.id });
      if (!updated) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.moderation_status",
        targetType: "venue",
        targetId: id,
        metadata: { fromStatus: venue.status, toStatus: status, ownerUidPresent: Boolean(venue.ownerUid) },
      });
      return { kind: "updated" as const };
    });

    if (result.kind === "missing") return { success: false, error: "Venue not found." };
    if (result.kind === "unclaimed") return { success: false, error: "The venue must be claimed by an approved host before publication." };
    if (result.kind === "verification_required") return { success: false, error: "An administrator must record a host-authority review with a restricted evidence reference before publication." };
    if (result.kind === "incomplete") return { success: false, error: result.message };
    if (result.kind === "active") return { success: false, error: "Resolve active bookings and UTR checks before hiding or rejecting this venue." };
    if (result.kind === "invalid") return { success: false, error: `Cannot change a venue from "${result.currentStatus}" to "${status}". Return it to pending review first.` };
    if (result.kind === "concurrent") return { success: false, error: "This venue changed during moderation. Refresh and retry." };

    revalidatePath("/admin");
    revalidatePath("/venues");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("[updateVenueStatus] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "Venue moderation could not be completed. No status change was committed." };
  }
}


// ── Host-authority verification (admin) ───────────────────────────────────────
// The evidence record itself must live in a separate restricted store. This
// action accepts only its opaque internal reference, never a document URL,
// phone number, email, identity number or free-form personal data.
const VenueVerificationSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  method: z.enum([
    "government_registry",
    "official_website",
    "authorization_document",
    "live_video",
    "phone_confirmed",
  ]),
  evidenceReference: z.string().trim().min(12).max(128)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]+$/, "Use the opaque ID of a restricted evidence record."),
});

const VerificationRevocationSchema = z.object({
  venueId: z.string().trim().min(1).max(120),
  reason: z.enum([
    "ownership_changed",
    "business_mismatch",
    "evidence_expired",
    "risk_flag",
    "manual_recheck",
  ]),
});

export async function verifyVenueAsAdmin(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required." };
  }

  const parsed = VenueVerificationSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    method: formData.get("method")?.toString() ?? "",
    evidenceReference: formData.get("evidenceReference")?.toString() ?? "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid verification request." };

  const { venueId, method, evidenceReference } = parsed.data;
  const evidenceReferenceHash = createHash("sha256").update(evidenceReference).digest("hex");

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: venues.id,
        status: venues.status,
        ownerUid: venues.ownerUid,
        verified: venues.verified,
        deletedAt: venues.deletedAt,
      }).from(venues).where(eq(venues.id, venueId)).limit(1).for("update");

      const venue = rows[0];
      if (!venue || venue.deletedAt || venue.status === "deleted") return { kind: "missing" as const };
      if (!venue.ownerUid) return { kind: "unclaimed" as const };
      if (venue.status !== "pending" && venue.status !== "inactive") {
        return { kind: "status" as const, status: venue.status };
      }
      if (venue.verified) return { kind: "unchanged" as const };

      const [updated] = await tx.update(venues)
        .set({ verified: true, updatedAt: new Date() })
        .where(and(
          eq(venues.id, venueId),
          eq(venues.status, venue.status),
          eq(venues.verified, false),
          isNull(venues.deletedAt),
        ))
        .returning({ id: venues.id });
      if (!updated) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.host_authority_reviewed",
        targetType: "venue",
        targetId: venueId,
        metadata: {
          method,
          evidenceReferenceHash,
          policyVersion: "host-authority-review-v1",
          outcome: "approved",
        },
      });
      return { kind: "updated" as const };
    });

    if (result.kind === "missing") return { success: false, error: "Venue not found." };
    if (result.kind === "unclaimed") return { success: false, error: "A listing must first be claimed by an authenticated host before authority review." };
    if (result.kind === "status") return { success: false, error: `Move this listing to pending or inactive review before verifying it (current: ${result.status}).` };
    if (result.kind === "concurrent") return { success: false, error: "The listing changed during review. Refresh and retry." };

    revalidatePath("/admin");
    revalidatePath("/venues");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("[verifyVenueAsAdmin] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The host-authority review could not be recorded. No verification change was committed." };
  }
}

export async function revokeVenueVerificationAsAdmin(formData: FormData): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required." };
  }

  const parsed = VerificationRevocationSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
  });
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid verification-revocation request." };

  const { venueId, reason } = parsed.data;
  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: venues.id,
        status: venues.status,
        verified: venues.verified,
        deletedAt: venues.deletedAt,
      }).from(venues).where(eq(venues.id, venueId)).limit(1).for("update");

      const venue = rows[0];
      if (!venue || venue.deletedAt || venue.status === "deleted") return { kind: "missing" as const };
      const mustDelist = venue.status === "published";
      if (!venue.verified && !mustDelist) return { kind: "unchanged" as const };

      const nextStatus = mustDelist ? "inactive" as const : venue.status;
      const [updated] = await tx.update(venues)
        .set({ verified: false, status: nextStatus, updatedAt: new Date() })
        .where(and(
          eq(venues.id, venueId),
          eq(venues.status, venue.status),
          eq(venues.verified, venue.verified),
          isNull(venues.deletedAt),
        ))
        .returning({ id: venues.id });
      if (!updated) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.host_authority_review_revoked",
        targetType: "venue",
        targetId: venueId,
        metadata: {
          reason,
          policyVersion: "host-authority-review-v1",
          previousStatus: venue.status,
          nextStatus,
          previousVerified: venue.verified,
        },
      });
      return { kind: "updated" as const, delisted: mustDelist };
    });

    if (result.kind === "missing") return { success: false, error: "Venue not found." };
    if (result.kind === "concurrent") return { success: false, error: "The listing changed during revocation. Refresh and retry." };

    revalidatePath("/admin");
    revalidatePath("/venues");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("[revokeVenueVerificationAsAdmin] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The verification revocation could not be recorded. No change was committed." };
  }
}

export async function updateVenuePriceAsAdmin(
  venueId: string,
  rawPrice: string
): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required." };
  }

  const id = venueId.trim();
  const parsedPrice = z.coerce.number().finite().min(500).max(9_999_999_999.99).safeParse(rawPrice);
  if (!id || id.length > 120) return { success: false, error: "Invalid venue ID." };
  if (!parsedPrice.success) return { success: false, error: "Price must be a valid amount of at least ₹500." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: venues.id,
        price: venues.price,
        status: venues.status,
        deletedAt: venues.deletedAt,
      }).from(venues).where(eq(venues.id, id)).limit(1).for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt || venue.status === "deleted") return { kind: "missing" as const };

      const nextPrice = parsedPrice.data.toFixed(2);
      const previousPrice = Number(venue.price);
      if (Number.isFinite(previousPrice) && previousPrice.toFixed(2) === nextPrice) {
        return { kind: "unchanged" as const };
      }

      const [updated] = await tx.update(venues)
        .set({ price: nextPrice, updatedAt: new Date() })
        .where(and(eq(venues.id, id), eq(venues.status, venue.status), isNull(venues.deletedAt)))
        .returning({ id: venues.id });
      if (!updated) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.price_updated",
        targetType: "venue",
        targetId: id,
        metadata: { fromPrice: venue.price, toPrice: nextPrice },
      });
      return { kind: "updated" as const };
    });

    if (result.kind === "missing") return { success: false, error: "Venue not found." };
    if (result.kind === "concurrent") return { success: false, error: "This venue changed during the price update. Refresh and retry." };
    revalidatePath("/admin");
    revalidatePath("/venues");
    return { success: true };
  } catch (error) {
    console.error("[updateVenuePriceAsAdmin] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The price update could not be completed. No price change was committed." };
  }
}

export async function deleteVenueAsAdmin(venueId: string): Promise<ActionResult> {
  let caller;
  try {
    caller = await requireAdmin();
  } catch {
    return { success: false, error: "Admin access required." };
  }

  const id = venueId.trim();
  if (!id || id.length > 120) return { success: false, error: "Invalid venue ID." };

  try {
    const result = await dbAtomic(async (tx) => {
      const rows = await tx.select({
        id: venues.id,
        status: venues.status,
        deletedAt: venues.deletedAt,
      }).from(venues).where(eq(venues.id, id)).limit(1).for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt || venue.status === "deleted") return { kind: "missing" as const };

      const active = await tx.select({ id: bookings.id }).from(bookings).where(and(
        eq(bookings.venueId, id),
        inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
        isNull(bookings.deletedAt),
      )).limit(1);
      if (active.length > 0) return { kind: "active" as const };

      const [deleted] = await tx.update(venues)
        .set({ deletedAt: new Date(), status: "deleted", updatedAt: new Date() })
        .where(and(eq(venues.id, id), eq(venues.status, venue.status), isNull(venues.deletedAt)))
        .returning({ id: venues.id });
      if (!deleted) return { kind: "concurrent" as const };

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.soft_deleted",
        targetType: "venue",
        targetId: id,
        metadata: { fromStatus: venue.status, toStatus: "deleted" },
      });
      return { kind: "deleted" as const };
    });

    if (result.kind === "missing") return { success: false, error: "Venue not found." };
    if (result.kind === "active") return { success: false, error: "Resolve active bookings and UTR checks before deleting this venue." };
    if (result.kind === "concurrent") return { success: false, error: "This venue changed during deletion. Refresh and retry." };
    revalidatePath("/admin");
    revalidatePath("/venues");
    revalidatePath("/");
    return { success: true };
  } catch (error) {
    console.error("[deleteVenueAsAdmin] Transaction failed:", error instanceof Error ? error.name : "unknown");
    return { success: false, error: "The venue could not be deleted. No deletion was committed." };
  }
}

// ── CLAIM an unclaimed (scraped/imported) venue ───────────────────────────────
// SECURITY: replaces the legacy client-side Firestore updateDoc that let any
// visitor claim a venue by writing ownerUid from the browser. Identity comes
// from the session; the venue must exist, be unclaimed, and stay unclaimed
// for the duration of the atomic transaction (row lock).
export async function claimVenue(formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  let caller;
  try {
    caller = await requireAuth();
  } catch (err: unknown) {
    return { success: false, error: err instanceof Error ? err.message : "Please sign in to claim a venue." };
  }

  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "A verified email address is required to claim a venue." };
  }
  const appUser = await getUserById(caller.uid);
  if (!appUser || appUser.deletedAt || (appUser.email && appUser.email.toLowerCase() !== caller.email.toLowerCase())) {
    return { success: false, error: "Your account profile needs secure verification before it can manage listings. Contact Citiviser support." };
  }

  const venueId = formData.get("venueId")?.toString() || "";
  if (!venueId || venueId.length > 120) return { success: false, error: "Invalid venue ID." };

  // Rate-limit claims per authenticated account. This does not prove property
  // ownership; every successful claim enters the existing admin moderation queue.
  const claimLimit = await checkRateLimit({
    key: `venue:claim:${caller.uid}`,
    max: 3,
    windowMs: 60 * 60 * 1000,
    failClosed: true,
  });
  if (!claimLimit.allowed) {
    return {
      success: false,
      error: claimLimit.backendUnavailable
        ? "Venue claiming is temporarily unavailable. Please retry shortly."
        : "You have reached the venue claim limit. Please try again later.",
    };
  }

  const raw = {
    propertyName:    (formData.get("propertyName")?.toString() || "").trim(),
    description:     (formData.get("description")?.toString() || "").trim(),
    location:        (formData.get("location")?.toString() || "").trim(),
    city:            (formData.get("city")?.toString() || "").trim(),
    state:           (formData.get("state")?.toString() || "").trim(),
    pincode:         (formData.get("pincode")?.toString() || "").trim(),
    price:           formData.get("price"),
    priceUnit:       formData.get("priceUnit")?.toString() || (formData.get("listingType")?.toString() === "Stay" ? "per_night" : "per_event"),
    maxGuestCapacity: formData.get("capacity"),
    amenities:       formData.getAll("amenities") as string[],
    ownerPhone:      (formData.get("ownerPhone")?.toString() || "").trim(),
    upiId:           (formData.get("upiId")?.toString() || "").trim(),
    listingType:     formData.get("listingType")?.toString() || "Venue",
    coverImage:      formData.get("coverImage")?.toString() || "",
  };

  const ClaimSchema = z.object({
    propertyName:    z.string().trim().min(5,  "Property name must be at least 5 characters").max(120),
    description:     z.string().trim().min(20, "Please add a short description (20+ characters)").max(5000),
    location:        z.string().trim().min(5,  "Please enter a street address").max(300),
    city:            z.string().trim().min(2,  "City is required").max(80),
    state:           z.string().trim().min(2,  "State is required").max(80),
    pincode:         z.string().trim().regex(/^\d{6}$/, "Invalid pincode — must be 6 digits"),
    price:           z.coerce.number().finite().min(500, "Price must be at least ₹500").max(9_999_999_999.99),
    priceUnit:       z.enum(["per_day", "per_night", "per_event"]).default("per_event"),
    maxGuestCapacity: z.coerce.number().int().min(1, "Capacity is required").max(100_000),
    amenities:       z.array(z.string().trim().max(60)).max(30).default([]),
    ownerPhone:      Schemas.phoneIndia,
    upiId:           Schemas.upiId,
    listingType:     z.enum(["Venue", "Stay"]),
    coverImage:      z.string().trim().max(2048).url("Invalid image URL").optional().or(z.literal("")),
  }).refine((value) => isVenuePriceUnitCompatible(value.listingType, value.priceUnit), {
    message: "Choose a billing unit that matches the listing type.",
    path: ["priceUnit"],
  });
  const parsed = ClaimSchema.safeParse(raw);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  const data = parsed.data;
  if (data.coverImage && !isSafeHttpsUrl(data.coverImage)) {
    return { success: false, error: "Cover image must be a valid https URL." };
  }

  // Make host access usable before transferring the listing owner. The
  // database transaction below still re-checks claimability and locks the row.
  if (!(await markHost(caller.uid))) {
    return {
      success: false,
      error: "Host access could not be activated safely. The venue was not claimed; please retry or contact support.",
    };
  }

  try {
    const db = getDb();
    const claimed = await dbAtomic(async (tx) => {
      const rows = await tx.select().from(venues).where(eq(venues.id, venueId)).limit(1).for("update");
      if (rows.length === 0) throw new Error("Venue not found.");
      const venue = rows[0];
      // Legacy catalog rows may be marked "published" even though they have no
      // owner. Such rows are not bookable; a claim atomically moves them to
      // pending moderation. Already-owned, deleted, or other states are rejected.
      if (!isVenueClaimable(venue)) {
        throw new Error("This venue cannot be claimed. It may already have an owner or require admin review.");
      }

      // Keep payout ownership stable for in-flight reservations. The venue
      // row lock above serializes against booking creation; explicitly reject
      // active booking references before changing owner contact/UPI details.
      const activeBookings = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venueId),
          inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
          isNull(bookings.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeBookings.length > 0) {
        throw new Error("This listing has an active reservation. Resolve it before transferring claim ownership.");
      }

      // Revalidate every legacy image at the trust boundary. Scraped/imported
      // galleries predate the current provider allowlist and are not trusted
      // merely because they are already stored in Postgres.
      const existingImages = Array.isArray(venue.images)
        ? venue.images.filter((image): image is string => isSafeHttpsUrl(image))
        : [];
      const existingCover = isSafeHttpsUrl(venue.coverImage) ? venue.coverImage : null;
      const selectedCover = data.coverImage || existingCover || existingImages[0] || null;
      if (!selectedCover) {
        throw new Error("A valid HTTPS cover photo from a supported image provider is required to claim this venue.");
      }
      if (venue.ownerUid) throw new Error("This venue already has an owner.");

      const safeImages = Array.from(new Set([selectedCover, ...existingImages])).slice(0, 10);

      await tx.update(venues).set({
        // Ownership — ALWAYS the verified caller
        ownerUid:   caller.uid,
        ownerEmail: caller.email ?? "",
        ownerName:  caller.name ?? caller.email?.split("@")[0] ?? "Host",
        ownerPhone: data.ownerPhone,
        hostUpiId:  data.upiId,
        // Listing data provided by the claimer
        propertyName:    data.propertyName,
        description:     data.description,
        address:         data.location,
        city:            data.city,
        state:           data.state,
        pincode:         data.pincode,
        price:           String(data.price),
        priceUnit:       data.priceUnit,
        maxGuestCapacity: data.maxGuestCapacity,
        amenities:       data.amenities,
        listingType:     data.listingType,
        coverImage:      selectedCover,
        images:          safeImages,
        // Moderation: claims go to the admin review queue, never auto-publish
        status:          "pending",
        verified:        false,
        updatedAt:       new Date(),
      }).where(eq(venues.id, venueId));
      return true;
    });

    if (claimed) {
      // Notify admins for moderation (best-effort)
      const adminEmail = process.env.ADMIN_EMAIL;
      if (adminEmail) {
        try {
          const { getUserByEmail } = await import("@/db/repo/users");
          const adminUser = await getUserByEmail(adminEmail);
          if (adminUser) {
            await dispatchNotification({
              uid:     adminUser.id,
              // A submitted claim remains pending until an admin decision.
              type:    "general",
              title:   "Venue claim submitted for review",
              message: `${data.propertyName} in ${data.city} was claimed and needs moderation.`,
              link:    "/admin",
            });
          }
        } catch (notifyErr: any) {
          console.warn("[claimVenue] admin notification failed:", notifyErr);
        }
      }
      // Host role/profile synchronization completed before the claim transaction.
      revalidatePath("/");
      revalidatePath("/venues");
      return { success: true, data: { venueId } };
    }
    return { success: false, error: "Claim failed." };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Claim failed." };
  }
}
