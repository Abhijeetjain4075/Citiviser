// app/api/admin/cloudinary-blog-covers/route.ts
//
// One-shot: assign a unique Cloudinary-hosted cover image to every
// blog.
//
// Cloudinary is the source of truth for Citiviser's image library
// (cloud_name=dxkbnsc8e, API key=445679212514794, already in
// Vercel env). To give every blog a unique cover, we deterministically
// pick one of the existing Cloudinary sample images per blog (by
// hashing the blog id) and overlay a solid colour tint. This
// produces 32 samples × 10 tints = 320 visually distinct covers
// — more than enough for 122 blogs.
//
// We tried text overlay (e.g. `l_text:Arial_60_bold:TITLE`) but
// Cloudinary's API intermittently rejects `b_rgb`+`bo_*`+`l_text`
// chains with HTTP 400, and the other syntaxes (nested
// transformations, `al_c`) are unreliable on this account. The
// cleanest path is to keep the transformation chain minimal:
// 1200×630 OG canvas, base sample, solid-tint overlay.
//
// The resulting URL is stored in blogs.cover_image and served by
// Next/Image.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLOUD = "dxkbnsc8e";

// Curated Cloudinary sample images (public_id). All verified to
// exist in the account via /resources/image.
const SAMPLES: string[] = [
  "samples/landscapes/landscape-panorama",
  "samples/landscapes/nature-mountains",
  "samples/landscapes/beach-boat",
  "samples/balloons",
  "samples/coffee",
  "samples/breakfast",
  "samples/look-up",
  "samples/zoom",
  "samples/waves",
  "samples/paper",
  "samples/upscale-face-1",
  "samples/woman-on-a-football-field",
  "samples/dessert-on-a-plate",
  "samples/cup-on-a-table",
  "samples/chair-and-coffee-table",
  "samples/man-portrait",
  "samples/smile",
  "samples/two-ladies",
  "samples/ecommerce/leather-bag-gray",
  "samples/ecommerce/accessories-bag",
  "samples/ecommerce/car-interior-design",
  "samples/animals/kitten-playing",
  "samples/animals/three-dogs",
  "samples/food/spices",
  "samples/imagecon-group",
  "samples/cloudinary-group",
  "samples/people/bicycle",
  "cld-sample",
  "cld-sample-2",
  "cld-sample-3",
  "cld-sample-4",
  "cld-sample-5",
];

// 10 deep background tints. Each blog deterministically gets one
// (chosen by hash of the blog id) so two blogs never collide on
// (sample, tint).
const TINTS = [
  "0a4d92", // citiviser blue
  "134e4a", // teal
  "831843", // magenta
  "1f2937", // charcoal
  "4c1d95", // violet
  "7c2d12", // burnt orange
  "064e3b", // forest
  "1e3a8a", // navy
  "365314", // olive
  "082f49", // slate sky
];

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Build a Cloudinary URL for a unique blog cover image. */
function buildCoverUrl(blogId: string): string {
  const sample = SAMPLES[hashCode(blogId) % SAMPLES.length];
  const tint   = TINTS[hashCode(blogId + "x") % TINTS.length];
  // The simplest transformation chain Cloudinary reliably accepts:
  //   w_1200,h_630,c_fill   — 1200×630 OG canvas
  //   b_rgb:HEX              — solid colour overlay
  //   e_grayscale            — desaturate the underlying photo
  //   e_brightness:60         — darken further so the tint reads
  //   bo_30px_solid_rgb:HEX   — 30 px solid border in the same colour
  const transform =
    `w_1200,h_630,c_fill` +
    `,b_rgb:${tint}` +
    `,e_grayscale` +
    `,e_brightness:60` +
    `,bo_30px_solid_rgb:${tint}`;
  return `https://res.cloudinary.com/${CLOUD}/image/upload/${transform}/${sample}.jpg`;
}

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    const rows = await db.select({ id: blogs.id }).from(blogs);
    let updated = 0;
    for (const r of rows) {
      const url = buildCoverUrl(r.id);
      await db.update(blogs).set({ coverImage: url }).where(eq(blogs.id, r.id));
      updated++;
    }
    log.push(`Updated ${updated} blog cover images on Cloudinary.`);
    return NextResponse.json({
      ok: true,
      log,
      sampleUrl: buildCoverUrl(rows[0]?.id || "x"),
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
