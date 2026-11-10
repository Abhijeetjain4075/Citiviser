"use server";
// app/actions/venue.ts — Enterprise Venue Engine (Postgres-backed)

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { dbAtomic } from "@/db/client";
import { auditLog, bookings, leads, moderationLogs, users, venues } from "@/db/schema";
import { createVenue as repoCreateVenue } from "@/db/repo/venues";
import { dispatchNotification } from "@/db/repo/notifications";
import { enhanceVenueListing } from "@/lib/groq";
import { makeSlug } from "@/lib/utils";
import { requireAuth, requireAdmin } from "@/lib/auth";
// adminAuth is no longer used — Supabase Auth replaces it. See lib/auth.ts.
import { pingWebSubHub } from "@/lib/rankEngine";
import { audit } from "@/lib/audit";
import type { ActionResult } from "@/types";
import { z } from "zod";
import { assertVerifiedHostAuthIdentity, promoteHostRole } from "@/lib/hostRole";
import { Schemas } from "@/lib/validation";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { generateId } from "@/lib/id";
import { getVenuePublicationBlockers } from "@/lib/venuePublication";

const VenueSchema = z.object({
  propertyName:      z.string().trim().min(5,  "Property name must be at least 5 characters"),
  description:       z.string().trim().min(20, "Please add a short description (20+ characters)"),
  category:          z.enum(["Banquet Hall", "Farmhouse", "Resort", "Conference Room", "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other"]),
  listingType:       z.enum(["Venue", "Stay"]),
  priceUnit:         z.enum(["per_event", "per_day", "per_hour", "per_person", "per_night", "per_month"]),
  location:          z.string().trim().min(5,  "Please enter a street address"),
  city:              z.string().trim().min(2,  "City is required"),
  state:             z.string().trim().min(2,  "State is required"),
  pincode:           z.string().trim().regex(/^\d{6}$/, "Invalid pincode — must be 6 digits"),
  price:             z.coerce.number().min(500, "Price must be at least ₹500"),
  advancePercentage: z.coerce.number().min(1).max(100).default(20),
  minGuestCapacity:  z.coerce.number().min(1).default(1),
  maxGuestCapacity:  z.coerce.number().min(1, "Maximum capacity is required"),
  amenities:         z.array(z.string().trim().max(60)).max(30).default([]),
  ownerUid:          z.string().trim().min(1,  "Owner UID missing"),
  ownerEmail:        z.string().trim().email("Invalid email address").optional().or(z.literal("")),
  ownerName:         z.string().trim().min(1,  "Owner name missing"),
  ownerPhone:        Schemas.phoneIndia,
  upiId:             Schemas.upiId,
}).superRefine((value, ctx) => {
  const validUnit = value.listingType === "Stay"
    ? value.priceUnit === "per_night" || value.priceUnit === "per_month"
    : ["per_event", "per_day", "per_hour", "per_person"].includes(value.priceUnit);
  if (!validUnit) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["priceUnit"],
      message: value.listingType === "Stay"
        ? "Stay pricing must be explicitly per night or per month."
        : "Venue pricing must be explicitly per event, day, hour or person.",
    });
  }
});

// Only https image URLs on allowlisted hosts (matches next.config remotePatterns).
const IMAGE_HOSTS = [
  "firebasestorage.googleapis.com", "storage.googleapis.com",
  "lh3.googleusercontent.com", "lh4.googleusercontent.com",
  "lh5.googleusercontent.com", "lh6.googleusercontent.com",
  "res.cloudinary.com", "images.unsplash.com", "www.gstatic.com",
  "gen.pollinations.ai",
];
function isAllowedImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return IMAGE_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
}
function isSafeHttpsUrl(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && isAllowedImageHost(u.hostname);
  } catch {
    return false;
  }
}

export async function createVenue(
  formData: FormData
): Promise<ActionResult<{ venueId: string }>> {
  const caller = await requireAuth();
  if (!caller.email || !caller.emailVerified) {
    return { success: false, error: "Verify your email address before submitting a property listing." };
  }
  const amenities = formData.getAll("amenities") as string[];

  const raw = {
    propertyName:     formData.get("propertyName")?.toString()     || "",
    description:      formData.get("description")?.toString()      || "",
    category:         formData.get("category")?.toString()         || "",
    listingType:      formData.get("listingType")?.toString()      || "Venue",
    priceUnit:        formData.get("priceUnit")?.toString()         || "",
    location:         formData.get("location")?.toString()         || "",
    city:             formData.get("city")?.toString()             || "",
    state:            formData.get("state")?.toString()            || "",
    pincode:          formData.get("pincode")?.toString()          || "",
    price:            formData.get("price"),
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

  try {
    // Ensure the trusted Supabase app_metadata and public profile role are
    // synchronized before any host inventory write. A failure blocks listing
    // creation so the new host is not left with an unusable customer session.
    await promoteHostRole(caller.uid, caller.isAdmin, caller.email);

    // AI enhancement is optional, but every paid model call must consume the
    // same distributed account/IP budget as POST /api/enhance-listing.
    // Fail closed for AI spend; keep the host's own description when the
    // quota is exhausted or the limiter cannot verify this request.
    let aiDescription = "";
    try {
      const requestHeaders = await headers();
      const clientIp = (
        requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
        requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        requestHeaders.get("x-real-ip") ||
        "unknown"
      ).slice(0, 45);
      const [accountLimit, ipLimit] = await Promise.all([
        checkRateLimit({
          key: `enhance:account:${caller.uid}`,
          max: 20,
          windowMs: 60 * 60 * 1000,
          failClosed: true,
        }),
        checkRateLimit({
          key: `enhance:ip:${clientIp}`,
          max: 20,
          windowMs: 60 * 60 * 1000,
          failClosed: true,
        }),
      ]);

      if (accountLimit.backendUnavailable || ipLimit.backendUnavailable) {
        console.warn("[Venue Engine] AI enhancement skipped: rate-limit store unavailable.");
      } else if (!accountLimit.allowed || !ipLimit.allowed) {
        console.warn("[Venue Engine] AI enhancement skipped: hourly quota reached.");
      } else {
        const aiResult = await enhanceVenueListing({
        propertyName:     data.propertyName,
        category:         data.category,
        location:         data.location,
        city:             data.city,
        minGuestCapacity: data.minGuestCapacity,
        maxGuestCapacity: data.maxGuestCapacity,
        price:            data.price,
        amenities:        data.amenities,
        description:      data.description,
        });
        aiDescription = aiResult.aiDescription ?? "";
      }
    } catch (aiErr: unknown) {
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
      priceUnit:         data.priceUnit,
    });

    // Also patch in the description column (not on createVenue API)
    if (aiDescription) {
      const db = getDb();
      await db.update(venues)
        .set({ description: aiDescription })
        .where(eq(venues.id, venueId));
    }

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
            type:    "venue_approved",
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
  status: "pending" | "rejected" | "inactive"
): Promise<ActionResult> {
  try {
    const caller = await requireAdmin();
    const db = getDb();
    await db
      .update(venues)
      .set({
        status,
        ...(status !== "pending" ? { verified: false } : {}),
        updatedAt: new Date(),
      })
      .where(eq(venues.id, venueId));

    await audit({
      actor: { uid: caller.uid, email: caller.email ?? undefined },
      action: "venue.status",
      target: { type: "venue", id: venueId },
      metadata: { status, verified: false },
    });
    revalidatePath("/admin");
    revalidatePath("/venues");
    revalidatePath("/api/venues");
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Update failed." };
  }
}

const VenuePublicationReviewSchema = z.object({
  venueId: z.string().trim().min(1).max(128),
  evidenceReference: z.string().trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{5,159}$/, "Use a 6–160 character evidence/case reference."),
  reason: z.string().trim().min(12).max(1200),
  evidenceReviewed: z.boolean(),
});

const ACTIVE_PUBLICATION_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;
const ACTIVE_PUBLICATION_LEAD_STATUSES = ["new", "pinged", "quoted", "pending_utr", "accepted", "paid"] as const;

function isReviewablePropertyPhoto(value: string | null | undefined): boolean {
  if (!value || typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      ["res.cloudinary.com", "firebasestorage.googleapis.com", "storage.googleapis.com"].includes(url.hostname.toLowerCase()) &&
      !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

/**
 * The only transition that can set venues.verified=true or status=published.
 * The admin attests to a separately reviewed case reference; this is a
 * documentary/operational review, never a claim of physical inspection or
 * government certification.
 */
export async function verifyAndPublishVenue(formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return { success: false, error: "Administrator access is required." };
  }

  const parsed = VenuePublicationReviewSchema.safeParse({
    venueId: formData.get("venueId")?.toString() ?? "",
    evidenceReference: formData.get("evidenceReference")?.toString() ?? "",
    reason: formData.get("reason")?.toString() ?? "",
    evidenceReviewed: formData.get("evidenceReviewed") === "on",
  });
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid venue verification review." };
  }
  const data = parsed.data;
  if (!data.evidenceReviewed) {
    return { success: false, error: "Independent ownership and listing evidence must be reviewed before publication." };
  }

  const db = getDb();
  let ownerUid: string | null = null;
  try {
    const rows = await db
      .select({ ownerUid: venues.ownerUid })
      .from(venues)
      .where(eq(venues.id, data.venueId))
      .limit(1);
    ownerUid = rows[0]?.ownerUid ?? null;
  } catch {
    return { success: false, error: "The venue review service is temporarily unavailable." };
  }
  if (!ownerUid) {
    return { success: false, error: "An unclaimed listing cannot be published. Complete the host ownership claim first." };
  }

  let hostAuth;
  try {
    hostAuth = await assertVerifiedHostAuthIdentity(ownerUid);
  } catch {
    return { success: false, error: "The listing owner does not have a current, verified Supabase host account." };
  }

  const requestHeaders = await headers();
  const requestIp = (
    requestHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ??
    requestHeaders.get("x-real-ip") ??
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    null
  )?.slice(0, 45) ?? null;
  const requestUserAgent = requestHeaders.get("user-agent")?.slice(0, 500) ?? null;

  try {
    const outcome = await dbAtomic(async (tx) => {
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, data.venueId))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || venue.deletedAt) {
        throw new Error("This listing is missing or deleted.");
      }
      if (venue.status === "published" && venue.verified) {
        const prior = await tx
          .select({ id: moderationLogs.id })
          .from(moderationLogs)
          .where(and(
            eq(moderationLogs.type, "venue_publication_review"),
            eq(moderationLogs.docId, venue.id),
            eq(moderationLogs.decision, "approved"),
          ))
          .limit(1)
          .for("update");
        if (prior.length > 0) return { venueId: venue.id, alreadyPublished: true };
        throw new Error("This listing is already public but lacks the expected verification audit record; escalate for reconciliation.");
      }
      if (venue.status !== "pending" || venue.verified) {
        throw new Error("Only an unverified pending listing can enter the publication review.");
      }
      if (venue.ownerUid !== ownerUid) {
        throw new Error("The listing owner changed during review. Refresh and retry.");
      }

      const ownerRows = await tx
        .select({
          id: users.id,
          supabaseUid: users.supabaseUid,
          role: users.role,
          isHost: users.isHost,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, ownerUid))
        .limit(1)
        .for("update");
      const owner = ownerRows[0];
      if (
        !owner ||
        owner.deletedAt ||
        owner.id !== ownerUid ||
        owner.supabaseUid !== ownerUid ||
        !owner.isHost ||
        (owner.role !== "host" && owner.role !== "admin")
      ) {
        throw new Error("The listing owner must have one active canonical host profile. Reconcile identity before publishing.");
      }

      const blockers = getVenuePublicationBlockers(venue);
      if (blockers.length > 0) {
        throw new Error(blockers.map((blocker) => blocker.message).join(" "));
      }
      if (!isReviewablePropertyPhoto(venue.coverImage)) {
        throw new Error("The cover photo must be an HTTPS property image stored in Cloudinary or Firebase Storage, not an AI or stock image.");
      }
      if (!(venue.images ?? []).some((url) => isReviewablePropertyPhoto(url))) {
        throw new Error("At least one reviewable property photograph is required.");
      }
      if (!Schemas.phoneIndia.safeParse(venue.ownerPhone).success) {
        throw new Error("Add a valid Indian host contact number before publication.");
      }
      if (!Schemas.upiId.safeParse(venue.hostUpiId).success) {
        throw new Error("Add a valid host UPI payee before publication.");
      }

      const activeBookings = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.venueId, venue.id),
          inArray(bookings.status, [...ACTIVE_PUBLICATION_BOOKING_STATUSES]),
          isNull(bookings.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeBookings.length > 0) {
        throw new Error("This listing has an active reservation and requires support reconciliation before publication.");
      }
      const activeLeads = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(and(
          eq(leads.venueId, venue.id),
          inArray(leads.status, [...ACTIVE_PUBLICATION_LEAD_STATUSES]),
          isNull(leads.deletedAt),
        ))
        .limit(1)
        .for("update");
      if (activeLeads.length > 0) {
        throw new Error("This listing has an active guest inquiry or quote and requires support reconciliation before publication.");
      }

      const now = new Date();
      await tx.update(venues).set({
        status: "published",
        verified: true,
        ownerEmail: hostAuth.email,
        updatedAt: now,
      }).where(eq(venues.id, venue.id));

      await tx.insert(moderationLogs).values({
        id: generateId("venueverify"),
        type: "venue_publication_review",
        docId: venue.id,
        authorUid: admin.uid,
        decision: "approved",
        reason: data.reason,
        scores: {
          evidenceReference: data.evidenceReference,
          evidenceReviewed: true,
          reviewScope: "host_authority_and_listing_details",
          hostUid: ownerUid,
          authRole: hostAuth.role,
          schemaVersion: 1,
        },
        createdAt: now,
      });

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: admin.uid,
        actorEmail: admin.email ?? null,
        action: "venue.verification.approved",
        targetType: "venue",
        targetId: venue.id,
        ip: requestIp,
        userAgent: requestUserAgent,
        metadata: {
          evidenceReference: data.evidenceReference,
          evidenceReviewed: true,
          reviewScope: "host_authority_and_listing_details",
          hostUid: ownerUid,
          published: true,
          verified: true,
        },
        createdAt: now,
      });

      return { venueId: venue.id, alreadyPublished: false };
    });

    for (const path of ["/", "/venues", "/admin", "/admin/venue-verification", "/api/venues", "/sitemap.xml", "/feed.xml"]) {
      try { revalidatePath(path); } catch (error) {
        console.error("[venuePublication] revalidation failed.", {
          path,
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
      }
    }
    return { success: true, data: { venueId: outcome.venueId } };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "The venue could not be verified and published.",
    };
  }
}

// ── CLAIM an unclaimed (scraped/imported) venue ───────────────────────────────
// SECURITY: replaces the legacy client-side Firestore updateDoc that let any
// visitor claim a venue by writing ownerUid from the browser. Identity comes
// from the session; the venue must exist, be unclaimed, and stay unclaimed
// for the duration of the atomic transaction (row lock).
/**
 * Compatibility guard: legacy callers that attempt direct ownership transfer
 * are denied. Claim requests must use submitVenueClaimRequest and require a
 * separate administrator evidence review before owner_uid can change.
 */
export async function claimVenue(_formData: FormData): Promise<ActionResult<{ venueId: string }>> {
  return {
    success: false,
    error: "Direct ownership transfer is disabled. Submit a claim request from the Host Portal for administrator review.",
  };
}
