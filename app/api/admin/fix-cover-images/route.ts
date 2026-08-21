// app/api/admin/fix-cover-images/route.ts
//
// One-shot: replace broken cover images on venues and blogs.
//
// The migration copied cover_image URLs from Firebase, where most
// of them pointed to gen.pollinations.ai (now returns 401) or to
// bracket characters like "]" (the Next/Image optimizer URL-encodes
// these to %5D and the page renders a broken image).
//
// This endpoint:
//   1. Venues — if images[0] is broken/missing/short, set it to a
//      category-aware Unsplash photo from a curated set.
//   2. Blogs — if cover_image is a pollinations.ai URL or empty,
//      set it to a category-aware Unsplash photo.
//
// All fallback URLs are public Unsplash images that work without
// any auth and are CDN-cached, so the image is served reliably.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { venues, blogs } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VENUE_DEFAULT: Record<string, string> = {
  "Banquet Hall":   "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Resort":         "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Farmhouse":      "https://images.unsplash.com/photo-1500382017468-9049fed747ef?q=80&w=1200&auto=format&fit=crop",
  "Conference Room":"https://images.unsplash.com/photo-1497366216548-37526070297c?q=80&w=1200&auto=format&fit=crop",
  "Marriage Garden":"https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  "Other":          "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop",
};

const BLOG_DEFAULT: Record<string, string> = {
  "Wedding Tips":     "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Corporate Events": "https://images.unsplash.com/photo-1511578314322-379afb476865?q=80&w=1200&auto=format&fit=crop",
  "Travel & Stays":   "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Venue Guide":      "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  "Host Guide":       "https://images.unsplash.com/photo-1556761175-4b46a572b786?q=80&w=1200&auto=format&fit=crop",
  "City Spotlights":  "https://images.unsplash.com/photo-1524492412937-b28074a5d7da?q=80&w=1200&auto=format&fit=crop",
  "Platform Updates": "https://images.unsplash.com/photo-1518770660439-4636190af475?q=80&w=1200&auto=format&fit=crop",
  "Default":          "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop",
};

function isBroken(url: string | null | undefined): boolean {
  if (!url) return true;
  if (url.length < 20) return true;     // bracket chars, single chars
  if (url === "]" || url === "[" || url === "}" || url === "{") return true;
  if (url.includes("gen.pollinations.ai")) return true; // 401s
  if (!/^https?:\/\//.test(url)) return true; // not a URL
  return false;
}

export async function GET() {
  const db = getDb();
  const log: string[] = [];
  try {
    // 1. Venues
    const allVenues = await db.select({ id: venues.id, propertyType: venues.propertyType, images: venues.images }).from(venues);
    let venueFixed = 0;
    for (const v of allVenues) {
      const imgs: string[] = Array.isArray(v.images) ? (v.images as string[]) : [];
      const first = imgs[0];
      if (isBroken(first)) {
        const url = VENUE_DEFAULT[(v.propertyType as string) || "Other"] || VENUE_DEFAULT["Other"];
        const next = [url, ...imgs.slice(1)];
        await db.update(venues).set({ images: next }).where(eq(venues.id, v.id));
        venueFixed++;
      }
    }
    log.push(`venues: fixed ${venueFixed} of ${allVenues.length}`);

    // 2. Blogs
    const allBlogs = await db.select({ id: blogs.id, category: blogs.category, coverImage: blogs.coverImage }).from(blogs);
    let blogFixed = 0;
    for (const b of allBlogs) {
      if (isBroken(b.coverImage as string | null)) {
        const url = BLOG_DEFAULT[(b.category as string) || "Default"] || BLOG_DEFAULT["Default"];
        await db.update(blogs).set({ coverImage: url }).where(eq(blogs.id, b.id));
        blogFixed++;
      }
    }
    log.push(`blogs: fixed ${blogFixed} of ${allBlogs.length}`);

    return NextResponse.json({ ok: true, log });
  } catch (err: any) {
    return NextResponse.json({ ok: false, err: err?.message, cause: err?.cause?.message, log }, { status: 500 });
  }
}
