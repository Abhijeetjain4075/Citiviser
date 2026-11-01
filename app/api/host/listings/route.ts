// app/api/host/listings/route.ts
//
// Host-side API for managing the authenticated host's own venue listings.
// Ownership is enforced by the database write predicate, not a check-then-act
// pair of queries.

import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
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

const UpdateImagesSchema = z.object({
  id: z.string().trim().min(1).max(128),
  images: z.array(ImageUrlSchema).max(MAX_IMAGES),
  coverImage: ImageUrlSchema.optional(),
}).strict();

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

  const limited = await hostListingsRateLimit(req, caller.uid, "write");
  if (limited) return limited;

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return privateJson(
      { error: bounded.status === 413 ? "Request body is too large." : "Invalid JSON body." },
      bounded.status,
    );
  }

  const parsed = UpdateImagesSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return privateJson({ error: parsed.error.issues[0]?.message ?? "Invalid listing image update." }, 400);
  }

  const { id, images, coverImage } = parsed.data;
  const db = getDb();

  // poka-yoke: the same atomic UPDATE checks listing identity, current owner,
  // and non-deleted state. A former owner's request cannot pass a stale
  // SELECT ownership check and then mutate a listing after a transfer.
  const updated = await db
    .update(venues)
    .set({
      images,
      ...(coverImage !== undefined ? { coverImage } : {}),
      updatedAt: new Date(),
    })
    .where(and(
      eq(venues.id, id),
      eq(venues.ownerUid, caller.uid),
      isNull(venues.deletedAt),
    ))
    .returning({ id: venues.id });

  if (updated.length === 0) {
    // Non-enumerating: missing, deleted, and no-longer-owned listings share
    // the same response so the endpoint does not disclose another owner's IDs.
    return privateJson({ error: "Listing not found or no longer available to this account." }, 404);
  }

  return privateJson({ ok: true });
}
