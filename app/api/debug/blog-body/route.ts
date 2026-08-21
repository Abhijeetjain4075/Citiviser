// app/api/debug/blog-body/route.ts
//
// Returns the body of a specific blog for inspection.

import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { blogs } from "@/db/schema";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id") ?? "bhopal-conference-rooms-monsoon-guide-h4nf";
  const db = getDb();
  const rows = await db.select({
    id: blogs.id,
    title: blogs.title,
    body: blogs.body,
    bodyLen: blogs.body,
    coverImage: blogs.coverImage,
  }).from(blogs).where(eq(blogs.id, id)).limit(1);
  const r = rows[0] as any;
  if (!r) return NextResponse.json({ err: "not found" }, { status: 404 });
  return NextResponse.json({
    id: r.id,
    title: r.title,
    bodyLen: r.body ? String(r.body).length : 0,
    bodyHead: r.body ? String(r.body).slice(0, 600) : null,
    bodyTail: r.body ? String(r.body).slice(-300) : null,
    coverImage: r.coverImage,
  });
}
