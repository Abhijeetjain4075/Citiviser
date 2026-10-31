// app/api/host/listings/route.ts
//
// Host asset API. The caller may read and update only their own venue gallery.
// Image URLs are provider-allowlisted, and gallery/cover changes are atomic.

import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { dbAtomic } from "@/db/transaction";
import { getDb } from "@/db/client";
import { auditLog, venues, venueAuthorityEvidence } from "@/db/schema";
import { generateId } from "@/lib/id";
import { isAllowedImageUrl } from "@/lib/cover";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 32 * 1024;
const MAX_IMAGES = 12;
const MAX_URL_LEN = 500;
const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

const IMAGE_URL_SCHEMA = z.string()
  .trim()
  .min(1)
  .max(MAX_URL_LEN)
  .refine(isAllowedImageUrl, "Image URL must use a supported HTTPS image provider.");

const PATCH_SCHEMA = z.object({
  id: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/),
  images: z.array(IMAGE_URL_SCHEMA).max(MAX_IMAGES),
  coverImage: IMAGE_URL_SCHEMA.nullable().optional(),
}).strict().superRefine((value, context) => {
  if (new Set(value.images).size !== value.images.length) {
    context.addIssue({
      code: "custom",
      path: ["images"],
      message: "Duplicate gallery images are not allowed.",
    });
  }

  if (typeof value.coverImage === "string" && !value.images.includes(value.coverImage)) {
    context.addIssue({
      code: "custom",
      path: ["coverImage"],
      message: "The cover image must also be present in the gallery.",
    });
  }
});

function isSameOriginRequest(req: NextRequest): boolean {
  const rawOrigin = req.headers.get("origin");
  if (!rawOrigin || rawOrigin === "null") return false;
  try {
    return new URL(rawOrigin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: PRIVATE_HEADERS });
}

function sameImages(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export async function GET(_req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return jsonError("Unauthorized", 401);
  }
  if (!caller.isHost && !caller.isAdmin) {
    return jsonError("Host access required.", 403);
  }

  let limits;
  try {
    const [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({
        key: `host-listings:read:user:${caller.uid}`,
        max: 120,
        windowMs: 60 * 60 * 1000,
        failClosed: true,
      }),
      checkRateLimit({
        key: `host-listings:read:ip:${getClientIP(_req)}`,
        max: 240,
        windowMs: 60 * 60 * 1000,
        failClosed: true,
      }),
    ]);
    limits = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  } catch {
    return jsonError("Your listings are temporarily unavailable.", 503);
  }
  if (limits) {
    return NextResponse.json({
      error: limits.backendUnavailable
        ? "Your listings are temporarily unavailable."
        : "Too many listing refreshes. Please try again later.",
    }, {
      status: limits.backendUnavailable ? 503 : 429,
      headers: {
        ...PRIVATE_HEADERS,
        "Retry-After": String(Math.max(1, Math.ceil((limits.resetAt - Date.now()) / 1000))),
      },
    });
  }

  try {
    const db = getDb();
    // This dashboard uses a bounded recent-listings window. Keep the response
    // shape stable, but never materialize an unbounded host collection.
    const rows = await db
      .select()
      .from(venues)
      .where(and(eq(venues.ownerUid, caller.uid), isNull(venues.deletedAt)))
      .orderBy(desc(venues.createdAt))
      .limit(200);

    // Expose only the host-safe evidence lifecycle summary. Object paths,
    // signed URLs, hashes, review identities and document metadata stay private.
    const evidenceRows = rows.length
      ? await db
          .select({
            venueId: venueAuthorityEvidence.venueId,
            method: venueAuthorityEvidence.method,
            status: venueAuthorityEvidence.status,
            fileSize: venueAuthorityEvidence.fileSize,
            createdAt: venueAuthorityEvidence.createdAt,
            reviewedAt: venueAuthorityEvidence.reviewedAt,
          })
          .from(venueAuthorityEvidence)
          .where(inArray(venueAuthorityEvidence.venueId, rows.map(row => row.id)))
          .orderBy(desc(venueAuthorityEvidence.createdAt))
      : [];

    const evidenceByVenue = new Map<string, typeof evidenceRows>();
    for (const evidence of evidenceRows) {
      const items = evidenceByVenue.get(evidence.venueId) ?? [];
      items.push(evidence);
      evidenceByVenue.set(evidence.venueId, items);
    }

    const responseVenues = rows.map(venue => ({
      ...venue,
      authorityEvidence: evidenceByVenue.get(venue.id) ?? [],
    }));

    return NextResponse.json({ venues: responseVenues }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to load your listings right now.", 503);
  }
}

export async function PATCH(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return jsonError("Unauthorized", 401);
  }
  if (!caller.isHost && !caller.isAdmin) {
    return jsonError("Host access required.", 403);
  }

  // This is a cookie-authenticated browser mutation. A missing Origin is
  // rejected as well as a mismatched one; callers must use the same-origin app.
  if (!isSameOriginRequest(req)) {
    return jsonError("Cross-origin request rejected.", 403);
  }

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return jsonError("Content-Type must be application/json.", 415);
  }

  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      key: `host-gallery:user:${caller.uid}`,
      max: 60,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
    checkRateLimit({
      key: `host-gallery:ip:${getClientIP(req)}`,
      max: 120,
      windowMs: 60 * 60 * 1000,
      failClosed: true,
    }),
  ]);
  const limit = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (limit) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json({
      error: limit.backendUnavailable
        ? "Gallery updates are temporarily unavailable."
        : "Too many gallery updates. Please try again later.",
    }, {
      status: limit.backendUnavailable ? 503 : 429,
      headers: { ...PRIVATE_HEADERS, "Retry-After": String(retryAfter) },
    });
  }

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return jsonError(
      bounded.status === 413 ? "Request body exceeds the 32 KB limit." : "Malformed JSON request body.",
      bounded.status,
    );
  }

  const parsed = PATCH_SCHEMA.safeParse(bounded.value);
  if (!parsed.success) {
    return jsonError("Invalid gallery update. Use supported image URLs and no more than 12 unique images.", 400);
  }

  try {
    const result = await dbAtomic(async (tx) => {
      // poka-yoke: locking the venue row couples ownership verification,
      // current-cover inspection and the subsequent update against concurrent
      // owner changes or overlapping gallery edits.
      const [venue] = await tx
        .select({
          id: venues.id,
          ownerUid: venues.ownerUid,
          status: venues.status,
          images: venues.images,
          coverImage: venues.coverImage,
        })
        .from(venues)
        .where(and(eq(venues.id, parsed.data.id), isNull(venues.deletedAt)))
        .limit(1)
        .for("update");

      if (!venue) return { kind: "not_found" as const };
      if (venue.ownerUid !== caller.uid) return { kind: "forbidden" as const };

      const images = parsed.data.images;
      const oldImages = (venue.images ?? []) as string[];
      let coverImage: string | null;

      if (parsed.data.coverImage !== undefined) {
        coverImage = parsed.data.coverImage;
      } else if (venue.coverImage && images.includes(venue.coverImage)) {
        coverImage = venue.coverImage;
      } else {
        // When the current cover is removed from the gallery, promote the
        // first remaining image. No dangling cover URL can survive a removal.
        coverImage = images[0] ?? null;
      }

      // A published listing must remain presentable. Removing its final image
      // or explicitly clearing its cover is rejected instead of silently
      // publishing an image-less venue.
      if (venue.status === "published" && (!images.length || !coverImage)) {
        return { kind: "published_requires_cover" as const };
      }

      const changed = !sameImages(oldImages, images) || (venue.coverImage ?? null) !== coverImage;
      if (!changed) return { kind: "unchanged" as const };

      const [updated] = await tx
        .update(venues)
        .set({
          images,
          coverImage,
          updatedAt: new Date(),
        })
        .where(and(
          eq(venues.id, venue.id),
          eq(venues.ownerUid, caller.uid),
          isNull(venues.deletedAt),
        ))
        .returning({ id: venues.id });

      if (!updated) return { kind: "not_found" as const };

      // Keep the audit record in the same transaction; failed audit writes
      // roll back the gallery mutation rather than leaving an unaudited change.
      await tx.insert(auditLog).values({
        id: generateId("audit"),
        actorUid: caller.uid,
        actorEmail: caller.email ?? null,
        action: "venue.gallery_updated",
        targetType: "venue",
        targetId: venue.id,
        ip: getClientIP(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 500) ?? null,
        metadata: {
          previousImageCount: oldImages.length,
          newImageCount: images.length,
          coverChanged: (venue.coverImage ?? null) !== coverImage,
        },
      });

      return { kind: "updated" as const, coverImage };
    });

    if (result.kind === "not_found") return jsonError("Listing not found.", 404);
    if (result.kind === "forbidden") return jsonError("Forbidden", 403);
    if (result.kind === "published_requires_cover") {
      return jsonError("Published listings must retain at least one gallery image and a cover photo.", 409);
    }

    return NextResponse.json({
      ok: true,
      changed: result.kind === "updated",
      coverImage: result.kind === "updated" ? result.coverImage : undefined,
    }, { headers: PRIVATE_HEADERS });
  } catch {
    return jsonError("Unable to update gallery images right now.", 503);
  }
}
