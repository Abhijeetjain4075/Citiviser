// app/api/debug/blog-feed/route.ts
//
// Find which column is breaking the *.from(blogs) read.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = { steps: [] };
  try {
    const db = getDb();
    out.steps.push("got db");

    // Test 1: Select only the safe text columns
    try {
      const r = await db.select({
        id: blogs.id,
        slug: blogs.slug,
        title: blogs.title,
        status: blogs.status,
        category: blogs.category,
        publishedAt: blogs.publishedAt,
        deletedAt: blogs.deletedAt,
      }).from(blogs).limit(1);
      out.t1_safe = { ok: true, len: r.length, firstId: r[0]?.id };
    } catch (e: any) { out.t1_safe = { ok: false, err: e?.message }; }

    // Test 2: With seoKeywords (text[])
    try {
      const r = await db.select({ id: blogs.id, seo: blogs.seoKeywords }).from(blogs).limit(1);
      out.t2_seo = { ok: true, len: r.length, seo: r[0]?.seo };
    } catch (e: any) { out.t2_seo = { ok: false, err: e?.message }; }

    // Test 3: With coverImage
    try {
      const r = await db.select({ id: blogs.id, cover: blogs.coverImage }).from(blogs).limit(1);
      out.t3_cover = { ok: true, len: r.length, coverType: typeof r[0]?.cover };
    } catch (e: any) { out.t3_cover = { ok: false, err: e?.message }; }

    // Test 4: With body
    try {
      const r = await db.select({ id: blogs.id, bodyLen: blogs.body }).from(blogs).limit(1);
      out.t4_body = { ok: true, len: r.length, bodyType: typeof r[0]?.bodyLen };
    } catch (e: any) { out.t4_body = { ok: false, err: e?.message }; }

    // Test 5: With subtitle
    try {
      const r = await db.select({ id: blogs.id, sub: blogs.subtitle }).from(blogs).limit(1);
      out.t5_sub = { ok: true, len: r.length, sub: r[0]?.sub };
    } catch (e: any) { out.t5_sub = { ok: false, err: e?.message }; }

    // Test 6: With excerpt
    try {
      const r = await db.select({ id: blogs.id, exc: blogs.excerpt }).from(blogs).limit(1);
      out.t6_excerpt = { ok: true, len: r.length, exc: r[0]?.exc };
    } catch (e: any) { out.t6_excerpt = { ok: false, err: e?.message }; }

    // Test 7: With all the booleans + integers
    try {
      const r = await db.select({
        id: blogs.id,
        ai: blogs.aiGenerated,
        vc: blogs.viewCount,
        rt: blogs.readTimeMin,
        sv: blogs.schemaVersion,
      }).from(blogs).limit(1);
      out.t7_nums = { ok: true, len: r.length, vals: r[0] };
    } catch (e: any) { out.t7_nums = { ok: false, err: e?.message }; }

    // Test 8: With seoTitle / seoDescription
    try {
      const r = await db.select({ id: blogs.id, t: blogs.seoTitle, d: blogs.seoDescription }).from(blogs).limit(1);
      out.t8_seoText = { ok: true, len: r.length, t: r[0]?.t, d: r[0]?.d };
    } catch (e: any) { out.t8_seoText = { ok: false, err: e?.message }; }

  } catch (err: any) {
    out.outerErr = err?.message;
  }
  return NextResponse.json(out);
}
