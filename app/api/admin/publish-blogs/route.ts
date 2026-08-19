// app/api/admin/publish-blogs/route.ts
//
// One-shot: mark every blog row as "published" + set publishedAt
// if it isn't set. The migration was conservative and defaulted
// any unknown status to "draft" so nothing was published, but
// the /blog page only shows status = 'published'. This endpoint
// bulk-publishes everything so the public blog feed works.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { sql, isNotNull, isNull } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const db = getDb();
  const result = await db
    .update(blogs)
    .set({
      status: "published",
      publishedAt: sql`COALESCE(${blogs.publishedAt}, NOW())`,
    })
    .where(sql`${blogs.status} <> 'published'`)
    .returning({ id: blogs.id, status: blogs.status });

  return NextResponse.json({ ok: true, published: result.length });
}
