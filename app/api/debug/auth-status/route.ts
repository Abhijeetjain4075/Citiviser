// app/api/debug/auth-status/route.ts
//
// Probes which Supabase / auth env vars are present on the Vercel
// deployment. Used to verify the auth wiring is complete.

import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VARS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_JWT_SECRET",
  "NEXT_PUBLIC_SUPABASE_PROJECT_REF",
  "ADMIN_EMAIL",
  "NEXT_PUBLIC_ADMIN_EMAIL",
  "NEXT_PUBLIC_SITE_URL",
  "DATABASE_URL",
];

export async function GET() {
  const out: any = {
    checkedAt: new Date().toISOString(),
    vars: {} as Record<string, boolean>,
    missing: [] as string[],
    jwtSecretLooksValid: false,
  };
  for (const v of VARS) {
    const present = !!(process.env as any)[v];
    (out.vars as any)[v] = present;
    if (!present) out.missing.push(v);
  }
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (secret) {
    out.jwtSecretLength = secret.length;
    out.jwtSecretLooksValid = secret.length >= 32;
  }
  return NextResponse.json(out);
}
