// app/api/debug/blog-slug/route.ts
//
// Reproduces the /blog/[slug] page query path step-by-step
// to find the 500 error.

import { NextResponse } from "next/server";
import { getBlogBySlug, listPublishedBlogs } from "@/db/repo/blogs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const out: any = {};
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug") ?? "rooftop-venues-in-ludhiana-during-monsoon-wm1h";

  try {
    const blog = await getBlogBySlug(slug);
    out.getBlogBySlug = { ok: true, found: !!blog, id: blog?.id, hasTitle: !!blog?.title, bodyLen: blog?.body ? String(blog.body).length : 0 };
  } catch (e: any) {
    out.getBlogBySlug = { ok: false, err: e?.message, cause: e?.cause?.message };
  }

  try {
    const rows = await listPublishedBlogs({ limit: 5 });
    out.listPublishedBlogs = { ok: true, len: rows.length, first: rows[0] ? { id: rows[0].id, title: rows[0].title } : null };
  } catch (e: any) {
    out.listPublishedBlogs = { ok: false, err: e?.message, cause: e?.cause?.message };
  }

  return NextResponse.json(out);
}
