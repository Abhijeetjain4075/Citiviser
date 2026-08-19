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
    const result = await listPublishedBlogs({ limit: 5 });
    const isArr = Array.isArray(result);
    const keys = isArr ? null : (result && typeof result === "object" ? Object.keys(result) : null);
    const rows = isArr ? result : (result as any)?.rows ?? result;
    return NextResponse.json({
      ok: true,
      isArr,
      keys,
      count: Array.isArray(rows) ? rows.length : null,
      sample: Array.isArray(rows) ? rows.slice(0, 2).map((r: any) => ({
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
