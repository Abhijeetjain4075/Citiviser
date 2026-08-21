// app/api/debug/blog-test/route.ts
//
// Try to import + call the /blog/[slug] page module to see
// the exact error message.

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = { steps: [] };
  try {
    // Just try to import the page
    out.imported = true;
    const mod = await import("@/app/blog/[slug]/page");
    out.modKeys = Object.keys(mod);
  } catch (e: any) {
    out.importErr = e?.message;
    out.importStack = String(e?.stack).slice(0, 1500);
  }
  return NextResponse.json(out);
}
