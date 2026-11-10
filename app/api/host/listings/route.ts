// app/api/host/listings/route.ts
//
// Host-side API for managing the authenticated host's own venue listings.
// Ownership is enforced by the database write predicate, not a check-then-act
// pair of queries.

import { NextRequest, NextResponse } from "next/server";
import { dbAtomic, getDb } from "@/db/client";
import { auditLog, users, venues } from "@/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { assertVerifiedAuthIdentity } from "@/lib/hostRole";
import { Schemas } from "@/lib/validation";
import { generateId } from "@/lib/id";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { rateLimitFailureResponse } from "@/lib/rateLimitResponse";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store" };
const MAX_BODY_BYTES = 16 * 1024;
const MAX_IMAGES = 12;
const MAX_URL_LENGTH = 500;

// Match next.config.mjs images.remotePatterns exactly. The write API must
// not persist URLs that the app's image renderer will reject.
const ALLOWED_IMAGE_HOSTS = new Set([
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
  "res.cloudinary.com",
  "images.unsplash.com",
  "www.gstatic.com",
  "gen.pollinations.ai",
]);

function isSafeImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      ALLOWED_IMAGE_HOSTS.has(url.hostname.toLowerCase()) &&
      (url.port === "" || url.port === "443") &&
      url.username === "" &&
      url.password === "" &&
      url.hash === ""
    );
  } catch {
    return false;
  }
}

async function hostListingsRateLimit(req: NextRequest, uid: string, action: "read" | "write") {
  const isWrite = action === "write";
  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      key: `host-listings:${action}:user:${uid}`,
      max: isWrite ? 24 : 120,
      windowMs: 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `host-listings:${action}:ip:${getClientIP(req)}`,
      max: isWrite ? 36 : 240,
      windowMs: 60 * 1000,
      failClosed: true,
    }),
  ]);

  return rateLimitFailureResponse([userLimit, ipLimit], {
    limited: "Too many listing requests. Please wait before trying again.",
    unavailable: "Listing service is temporarily unavailable. Please retry shortly.",
  });
}

const ImageUrlSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_URL_LENGTH)
  .url()
  .refine(isSafeImageUrl, "Image URLs must use HTTPS without credentials or fragments.");

const UpdateListingSchema = z.object({
  id: z.string().trim().min(1).max(128),
  images: z.array(ImageUrlSchema).max(MAX_IMAGES).optional(),
  coverImage: ImageUrlSchema.optional(),
  ownerName: z.string().trim().min(2).max(120).optional(),
  ownerPhone: Schemas.phoneIndia.optional(),
  hostUpiId: Schemas.upiId.optional(),
  price: z.coerce.number().min(500).max(100_000_000).optional(),
  priceUnit: z.enum(["per_event", "per_day", "per_hour", "per_person", "per_night", "per_month"]).optional(),
  address: z.string().trim().min(5).max(300).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/).optional(),
  description: z.string().trim().min(20).max(4000).optional(),
}).strict().refine((value) => Object.keys(value).some((key) => key !== "id"), {
  message: "Provide at least one listing field to update.",
});

function privateJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}

export async function GET(_req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return privateJson({ error: "Unauthorized" }, 401);
  }

  const limited = await hostListingsRateLimit(_req, caller.uid, "read");
  if (limited) return limited;

  const db = getDb();
  const rows = await db
    .select()
    .from(venues)
    .where(and(eq(venues.ownerUid, caller.uid), isNull(venues.deletedAt)))
    .orderBy(desc(venues.createdAt));

  return privateJson({ venues: rows });
}

export async function PATCH(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return privateJson({ error: "Unauthorized" }, 401);
  }

  if (!caller.email || !caller.emailVerified) {
    return privateJson({ error: "Verify your current email before updating a listing." }, 403);
  }

  const limited = await hostListingsRateLimit(req, caller.uid, "write");
  if (limited) return limited;

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return privateJson(
      { error: bounded.status === 413 ? "Request body is too large." : "Invalid JSON body." },
      bounded.status,
    );
  }

  const parsed = UpdateListingSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return privateJson({ error: parsed.error.issues[0]?.message ?? "Invalid listing update." }, 400);
  }
  const { id, ...patch } = parsed.data;

  try {
    await assertVerifiedAuthIdentity(caller.uid, caller.email);
  } catch {
    return privateJson({ error: "The current verified account could not be confirmed." }, 403);
  }

  try {
    const outcome = await dbAtomic(async (tx) => {
      // Lock the venue before the owner profile. The same venue-first order is
      // used by inquiries, payment submission and venue-claim decisions.
      const venueRows = await tx
        .select()
        .from(venues)
        .where(eq(venues.id, id))
        .limit(1)
        .for("update");
      const venue = venueRows[0];
      if (!venue || venue.deletedAt || venue.ownerUid !== caller.uid) return null;

      const ownerRows = await tx
        .select({
          id: users.id,
          supabaseUid: users.supabaseUid,
          role: users.role,
          isHost: users.isHost,
          deletedAt: users.deletedAt,
        })
        .from(users)
        .where(eq(users.id, caller.uid))
        .limit(1)
        .for("update");
      const owner = ownerRows[0];
      if (
        !owner ||
        owner.deletedAt ||
        owner.id !== caller.uid ||
        owner.supabaseUid !== caller.uid ||
        !owner.isHost ||
        (owner.role !== "host" && owner.role !== "admin")
      ) {
        throw new Error("A canonical active host profile is required to edit this listing.");
      }

      const nextListingType = venue.listingType;
      const nextPriceUnit = patch.priceUnit ?? venue.priceUnit;
      if (
        nextPriceUnit &&
        ((nextListingType === "Stay" && !["per_night", "per_month"].includes(nextPriceUnit)) ||
          (nextListingType === "Venue" && !["per_event", "per_day", "per_hour", "per_person"].includes(nextPriceUnit)))
      ) {
        throw new Error(nextListingType === "Stay"
          ? "Stay pricing must be per night or per month."
          : "Venue pricing must be per event, day, hour or person.");
      }

      const hadPublicReview = venue.status === "published" || venue.verified;
      const update: Record<string, unknown> = {
        ...patch,
        ownerEmail: caller.email,
        updatedAt: new Date(),
      };
      if (hadPublicReview) {
        // A material edit invalidates the previous documentary review.
        update.status = "pending";
        update.verified = false;
      }

      const updatedRows = await tx
        .update(venues)
        .set(update)
        .where(and(
          eq(venues.id, id),
          eq(venues.ownerUid, caller.uid),
          isNull(venues.deletedAt),
        ))
        .returning({ id: venues.id, status: venues.status, verified: venues.verified });
      if (updatedRows.length !== 1) return null;

      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email,
        action: "venue.owner_updated",
        targetType: "venue",
        targetId: id,
        ip: getClientIP(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
        metadata: {
          changedFields: Object.keys(patch).sort(),
          publicationReviewInvalidated: hadPublicReview,
          statusAfter: updatedRows[0].status,
          verifiedAfter: updatedRows[0].verified,
        },
      });

      return updatedRows[0];
    });

    if (!outcome) {
      // Non-enumerating: missing, deleted, and no-longer-owned records share one response.
      return privateJson({ error: "Listing not found or no longer available to this account." }, 404);
    }

    return privateJson({
      ok: true,
      status: outcome.status,
      verified: outcome.verified,
      publicationReviewRequired: outcome.status !== "published" || !outcome.verified,
    });
  } catch (error) {
    console.error("[hostListings] update failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return privateJson({
      error: error instanceof Error ? error.message : "Listing update failed.",
    }, 400);
  }
}
