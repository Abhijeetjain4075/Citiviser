// app/api/debug/blogs/route.ts
//
// Returns a sample of blogs with their status / deletedAt so we
// can diagnose why /blog shows "No published insights yet".

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { desc, sql } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();

  const total = await db.select({ c: sql<number>`count(*)` }).from(blogs);
  const byStatus = await db
    .select({ status: blogs.status, c: sql<number>`count(*)` })
    .from(blogs)
    .groupBy(blogs.status);
  const deleted = await db
    .select({ c: sql<number>`count(*)` })
    .from(blogs)
    .where(sql`${blogs.deletedAt} IS NOT NULL`);
  const sample = await db
    .select({
      id: blogs.id,
      slug: blogs.slug,
      title: blogs.title,
      status: blogs.status,
      category: blogs.category,
      publishedAt: blogs.publishedAt,
      deletedAt: blogs.deletedAt,
    })
    .from(blogs)
    .orderBy(desc(blogs.publishedAt))
    .limit(5);

  return NextResponse.json({ total: total[0]?.c, byStatus, deletedCount: deleted[0]?.c, sample });
}
