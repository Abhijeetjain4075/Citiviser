// app/api/debug/blog-feed/route.ts
//
// Mirrors the exact query that /blog uses (listPublishedBlogs) and
// returns the first 5 rows so we can see what the page query sees.

import { NextResponse } from "next/server";
import { listPublishedBlogs } from "@/db/repo/blogs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await listPublishedBlogs({ limit: 5 });
    return NextResponse.json({
      ok: true,
      count: rows.length,
      sample: rows.map((r: any) => ({
        id: r.id,
        slug: r.slug,
        title: r.title,
        status: r.status,
        category: r.category,
        publishedAt: r.publishedAt,
        deletedAt: r.deletedAt,
        coverImageLen: r.coverImage ? String(r.coverImage).length : 0,
        bodyLen: r.body ? String(r.body).length : 0,
      })),
    });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message, cause: err?.cause?.message, code: err?.cause?.code }, { status: 500 });
  }
}
