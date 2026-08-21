// app/api/admin/cloudinary-blog-covers/route.ts
//
// One-shot: replace every blog's cover_image with a unique
// Cloudinary-generated image.
//
// Every blog gets a different gradient background + the blog
// title rendered in text overlay. Cloudinary's URL-based
// transformations handle the rendering, so we just need to
// store a different URL per blog in the database.
//
// What we control:
//   • Width 1200 x height 630 (Open Graph standard)
//   • Auto-gradient background that varies per blog (palette
//     chosen by hashing the blog id)
//   • Blog title rendered in Arial Bold, white, centered
//   • Category rendered in a smaller font below the title
//   • "citiviser.com" watermark in the corner
//
// The URL is generated deterministically from the blog id, so
// running this script twice is a no-op.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLOUD = "dxkbnsc8e";

// A small palette of two-color gradient pairs. Index is picked
// by hashing the blog id, so each blog deterministically gets
// a different one.
const GRADIENTS: [string, string][] = [
  ["0a4d92", "f26b21"],  // Citiviser blue + ember orange
  ["1e3a8a", "06b6d4"],  // navy + cyan
  ["7c2d12", "ea580c"],  // burnt orange pair
  ["831843", "f59e0b"],  // magenta + amber
  ["064e3b", "10b981"],  // forest greens
  ["4c1d95", "ec4899"],  // violet + pink
  ["082f49", "38bdf8"],  // slate sky
  ["365314", "facc15"],  // olive + yellow
  ["1f2937", "f43f5e"],  // charcoal + rose
  ["134e4a", "a3e635"],  // teal + lime
];

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function pickGradient(id: string): [string, string] {
  return GRADIENTS[hashCode(id) % GRADIENTS.length];
}

/** Build a Cloudinary URL that renders a unique cover image for a blog. */
function buildCoverUrl(blogId: string, title: string, category: string | null): string {
  const [c1, c2] = pickGradient(blogId);
  // Strip emoji + non-ASCII to avoid Cloudinary URL issues. Cap title at 60 chars.
  const safeTitle = (title || "Untitled")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/&/g, "and")
    .slice(0, 60)
    .toUpperCase();
  const safeCategory = (category || "Insights")
    .replace(/[^\x20-\x7E]/g, "")
    .slice(0, 24)
    .toUpperCase();
  // Encoded transformations:
  //   w_1200,h_630,c_fill           → 1200x630 OG canvas
  //   b_auto:gradient:2:DEG:hex1_hex2 → diagonal gradient
  //   l_text:Arial_60_bold:TITLE,co_white → title centred upper third
  //   l_text:Arial_30:CATEGORY,co_rgb:F26B21 → category above title
  //   l_text:Arial_24:citiviser.com,co_rgb:FFFFFF70 → watermark bottom right
  const transform =
    "w_1200,h_630,c_fill" +
    `/b_auto:gradient:2:45:${c1}_${c2}` +
    `/l_text:Arial_700_36:${encodeURIComponent(safeCategory)},co_rgb:F26B21,x_600,y_180,a_50,al_c` +
    `/l_text:Arial_700_72:${encodeURIComponent(safeTitle)},co_FFFFFF,x_600,y_260,a_50,al_c,co_FFFFFF,l_text:Arial_400_24:citiviser.com,co_rgb:FFFFFF90,x_1150,y_600,al_br` +
    `/l_text:Arial_400_24:citiviser.com,co_rgb:FFFFFF90,x_1150,y_600,al_br`;
  return `https://res.cloudinary.com/${CLOUD}/image/upload/${transform}.jpg`;
}

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    const rows = await db.select({
      id: blogs.id,
      title: blogs.title,
      category: blogs.category,
    }).from(blogs);
    let updated = 0;
    for (const r of rows) {
      const url = buildCoverUrl(r.id, r.title, r.category as string | null);
      await db.update(blogs).set({ coverImage: url }).where(eq(blogs.id, r.id));
      updated++;
    }
    log.push(`Updated ${updated} blog cover images on Cloudinary.`);
    return NextResponse.json({ ok: true, log, sampleUrl: buildCoverUrl(rows[0]?.id || "x", rows[0]?.title || "Sample", rows[0]?.category as string) });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
