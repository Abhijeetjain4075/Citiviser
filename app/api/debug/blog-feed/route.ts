// app/api/debug/blog-feed/route.ts
//
// Returns a sample of published blogs. Calls listPublishedBlogs
// with the same args the /blog page uses.

import { NextResponse } from "next/server";
import { listPublishedBlogs } from "@/db/repo/blogs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = {};
  try {
    out.fnType = typeof listPublishedBlogs;
    out.fnName = listPublishedBlogs.name;

    const result: any = await listPublishedBlogs({ limit: 5 });
    out.isArr   = Array.isArray(result);
    out.hasRows = result && typeof result === "object" ? Object.keys(result) : null;
    out.count   = Array.isArray(result) ? result.length
                  : (result && Array.isArray(result.rows) ? result.rows.length : null);
    out.firstId = Array.isArray(result) ? result?.[0]?.id
                  : result?.rows?.[0]?.id ?? null;
  } catch (err: any) {
    out.threw = true;
    out.err   = err?.message;
    out.cause = err?.cause?.message;
    out.code  = err?.cause?.code;
  }
  return NextResponse.json(out);
}
