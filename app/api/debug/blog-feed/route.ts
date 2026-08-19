// app/api/debug/blog-feed/route.ts
//
// Step-by-step debug of listPublishedBlogs.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { eq, isNull, and, desc } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = { steps: [] };
  try {
    const db = getDb();
    out.steps.push("got db");

    // 1. Plain select
    try {
      const r1: any = await db.select().from(blogs).limit(1);
      out.step1 = { ok: true, isArr: Array.isArray(r1), len: Array.isArray(r1) ? r1.length : null, first: r1?.[0]?.id ?? r1?.rows?.[0]?.id };
    } catch (e: any) { out.step1 = { ok: false, err: e?.message }; }

    // 2. Filter by status only
    try {
      const r2: any = await db.select().from(blogs).where(eq(blogs.status, "published" as any)).limit(1);
      out.step2 = { ok: true, isArr: Array.isArray(r2), len: Array.isArray(r2) ? r2.length : null, first: r2?.[0]?.id };
    } catch (e: any) { out.step2 = { ok: false, err: e?.message }; }

    // 3. Filter by status + deletedAt null
    try {
      const r3: any = await db.select().from(blogs).where(and(eq(blogs.status, "published" as any), isNull(blogs.deletedAt))).limit(1);
      out.step3 = { ok: true, isArr: Array.isArray(r3), len: Array.isArray(r3) ? r3.length : null, first: r3?.[0]?.id };
    } catch (e: any) { out.step3 = { ok: false, err: e?.message }; }

    // 4. With orderBy
    try {
      const r4: any = await db.select().from(blogs).where(and(eq(blogs.status, "published" as any), isNull(blogs.deletedAt))).orderBy(desc(blogs.publishedAt)).limit(1);
      out.step4 = { ok: true, isArr: Array.isArray(r4), len: Array.isArray(r4) ? r4.length : null, first: r4?.[0]?.id };
    } catch (e: any) { out.step4 = { ok: false, err: e?.message }; }

    // 5. Same as listPublishedBlogs minus offset
    try {
      const conds: any[] = [eq(blogs.status, "published"), isNull(blogs.deletedAt)];
      const r5: any = await db.select().from(blogs).where(and(...conds)).orderBy(desc(blogs.publishedAt)).limit(5);
      out.step5 = { ok: true, isArr: Array.isArray(r5), len: Array.isArray(r5) ? r5.length : null };
    } catch (e: any) { out.step5 = { ok: false, err: e?.message, cause: e?.cause?.message }; }
  } catch (err: any) {
    out.outerErr = err?.message;
  }
  return NextResponse.json(out);
}
