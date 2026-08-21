// app/api/debug/imports/route.ts
//
// Diagnose which module is failing to load on the server.

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const out: any = {};

  // Try loading each suspect module one by one
  const tests: [string, () => Promise<any>][] = [
    ["dompurify",  () => import("dompurify")],
    ["react-markdown", () => import("react-markdown")],
    ["remark-gfm", () => import("remark-gfm")],
    ["isomorphic-dompurify", () => import("isomorphic-dompurify")],
    ["jsdom", () => import(/* webpackIgnore: true */ "jsdom" as any)],
    ["cheerio", () => import("cheerio")],
  ];

  for (const [name, fn] of tests as [string, () => Promise<any>][]) {
    try {
      const mod: any = await fn();
      out[name] = { ok: true, keys: Object.keys(mod).slice(0, 5) };
    } catch (e: any) {
      out[name] = { ok: false, err: String(e?.message).slice(0, 300) };
    }
  }

  return NextResponse.json(out);
}
