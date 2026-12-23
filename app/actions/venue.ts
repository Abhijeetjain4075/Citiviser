"use server";
// app/actions/venue.ts — Enterprise Venue Engine (Postgres-backed)

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, dbAtomic } from "@/db/client";
import { venues } from "@/db/schema";
import { createVenue as repoCreateVenue } from "@/db/repo/venues";
import { dispatchNotification } from "@/db/repo/notifications";
import { enhanceVenueListing } from "@/lib/groq";
import { requireAuth } from "@/lib/auth";
import { authorizeAdmin } from "@/lib/adminAuthorization";
// adminAuth is no longer used — Supabase Auth replaces it. See lib/auth.ts.
import { pingWebSubHub } from "@/lib/rankEngine";
import { auditTx } from "@/lib/audit";
import type { ActionResult, VenueCategory } from "@/types";
import { z } from "zod";
import { promoteHostRole } from "@/lib/hostRole";
import { Schemas } from "@/lib/validation";
import { checkRateLimit } from "@/db/repo/rateLimit";
import { toActionError } from "@/lib/actionErrors";
import { isAllowedImageUrl } from "@/lib/imageHosts";
import { getBootstrapAdminEmail } from "@/lib/authCookies";
import { revalidateVenueSurfaces } from "@/lib/revalidateVenue";

const VenueSchema = z.object({
  propertyName:      z.string().trim().min(5,  "Property name must be at least 5 characters"),
  description:       z.string().trim().min(20, "Please add a short description (20+ characters)"),
  category:          z.enum(["Banquet Hall", "Farmhouse", "Resort", "Conference Room", "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other"]),
  listingType:       z.enum(["Venue", "Stay"]),
  location:          z.string().trim().min(5,  "Please enter a street address"),
  city:              z.string().trim().min(2,  "City is required"),
  state:             z.string().trim().min(2,  "State is required"),
  pincode:           z.string().trim().regex(/^\d{6}$/, "Invalid pincode — must be 6 digits"),
  price:             z.coerce.number().min(500, "Price must be at least ₹500"),
  // NOTE: no advancePercentage. The advance is a platform constant
  // (lib/bookingPolicy.ts PLATFORM_ADVANCE_PERCENTAGE); the old schema
  // validated a form field that no UI rendered and that was then discarded —
  // a false promise that the host could set their own advance split.
  minGuestCapacity:  z.coerce.number().min(1).default(1),
  maxGuestCapacity:  z.coerce.number().min(1, "Maximum capacity is required"),
  amenities:         z.array(z.string().trim().max(60)).max(30).default([]),
  ownerUid:          z.string().trim().min(1,  "Owner UID missing"),
  ownerEmail:        z.string().trim().email("Invalid email address").optional().or(z.literal("")),
  ownerName:         z.string().trim().min(1,  "Owner name missing"),
  ownerPhone:        Schemas.phoneIndia,
  upiId:             Schemas.upiId,
});

// Only https image URLs on allowlisted hosts. The allowlist lives in
// lib/imageHosts.ts — one definition, shared with next.config remotePatterns,
// the host listings API, the blog cover resolver and image analysis.
function isSafeHttpsUrl(value: string | null | undefined): boolean {
  return isAllowedImageUrl(value);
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
    location:         formData.get("location")?.toString()         || "",
    city:             formData.get("city")?.toString()             || "",
    state:            formData.get("state")?.toString()            || "",
    pincode:          formData.get("pincode")?.toString()          || "",
    price:            formData.get("price"),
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
  // confidence. Hosts upload before submit (server-signed Cloudinary upload).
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

    // Listing-creation quota. Previously only the optional AI enhancement
    // sub-call was throttled while the listing write itself was unlimited, so
    // any verified account could create unbounded `pending` venues (each of
    // which also notifies the admin inbox). Fail closed: a Postgres-backed
    // limiter that cannot answer must not open the write path.
    const listingHeaders = await headers();
    const listingIp = (
      listingHeaders.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
      listingHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      listingHeaders.get("x-real-ip") ||
      "unknown"
    ).slice(0, 45);
    const [accountListingLimit, ipListingLimit] = await Promise.all([
      checkRateLimit({
        key: `venue:create:account:${caller.uid}`,
        max: 5,
        windowMs: 24 * 60 * 60 * 1000,
        failClosed: true,
      }),
      checkRateLimit({
        key: `venue:create:ip:${listingIp}`,
        max: 10,
        windowMs: 24 * 60 * 60 * 1000,
        failClosed: true,
      }),
    ]);
    if (accountListingLimit.backendUnavailable || ipListingLimit.backendUnavailable) {
      return { success: false, error: "Listing submission protection is temporarily unavailable. Please retry shortly." };
    }
    if (!accountListingLimit.allowed) {
      return { success: false, error: "You have submitted 5 listings in the last 24 hours. Please wait before adding another." };
    }
    if (!ipListingLimit.allowed) {
      return { success: false, error: "Too many listing submissions from this network today. Please try again tomorrow." };
    }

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
      propertyType:      data.category as VenueCategory,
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
    const adminEmail = getBootstrapAdminEmail() || null;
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
      } catch (adminLookupErr: unknown) {
        console.warn("[Venue Engine] Could not resolve admin UID for venue-review notification:", adminLookupErr);
      }
    }

    return { success: true, data: { venueId } };
  } catch (e: unknown) {
    return {
      success: false,
      error: toActionError(e, "Venue submission failed.", "venue.create"),
    };
  }
}

// ── Approve / Reject (admin) ──────────────────────────────────────────────────
export async function updateVenueStatus(
  venueId: string,
  status:   "published" | "pending" | "rejected" | "inactive"
): Promise<ActionResult> {
  try {
    const caller = (await authorizeAdmin({ risk: "moderate" })).caller;
    // F-047: publication requires a genuine host owner. An administrator-owned
    // seed record cannot be published or auto-verified. Publication approval is
    // separate from the evidence-based verified badge.
    await dbAtomic(async (tx) => {
      const rows = await tx
        .select({ id: venues.id, status: venues.status, ownerUid: venues.ownerUid, deletedAt: venues.deletedAt })
        .from(venues)
        .where(eq(venues.id, venueId))
        .limit(1)
        .for("update");
      const venue = rows[0];
      if (!venue || venue.deletedAt) throw new Error("Venue not found.");
      if (status === "published" && (!venue.ownerUid || venue.ownerUid === caller.uid)) {
        throw new Error("Venue cannot be published until a genuine host claim is approved.");
      }
      await tx
        .update(venues)
        .set({ status, updatedAt: new Date() })
        .where(eq(venues.id, venueId));
      await auditTx(tx, {
        actor: { uid: caller.uid, email: caller.email ?? undefined },
        action: "venue.status",
        target: { type: "venue", id: venueId },
        metadata: { before: venue.status, after: status },
      });
    });
    // The homepage is ISR (revalidate = 60). Without this invalidation a venue
    // approved here would stay invisible for up to a minute, which reads as a
    // failed publish to the host and to the admin who just clicked Approve.
    revalidatePath("/");
    revalidatePath("/admin");
    revalidatePath("/venues");
    // /venues/[slug] and /[city] are ISR: drop the cached copies so a publish,
    // unpublish or rejection is visible immediately.
    await revalidateVenueSurfaces(venueId);
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: toActionError(e, "Update failed.", "venue.updateStatus") };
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
