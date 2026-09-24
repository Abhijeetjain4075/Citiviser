// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Postgres (was: Firebase Admin).
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { createErrorLog } from "@/db/repo/notifications";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  // FIX: checkRateLimit is async (Postgres-backed) — the missing await made
  // `!Promise` always false and the limit never enforced. Unauthenticated
  // error-log writes are also size-capped below.
  const rl = await checkRateLimit({ key: `log-error:${ip}`, max: 30, windowMs: 10 * 60 * 1000 });
  if (!rl.allowed) {
    // Returning 200 so an over-eager client doesn't break the user's experience.
    return NextResponse.json({ ok: true, rateLimited: true });
  }

  try {
    const body = await req.json().catch(() => ({}));

    await createErrorLog({
      message:    String(body.message ?? "Unknown frontend error").slice(0, 500),
      stack:      String(body.stack   ?? "").slice(0, 2000) || null,
      url:        String(body.url     ?? req.headers.get("referer") ?? "Unknown URL").slice(0, 300),
      userAgent:  (req.headers.get("user-agent") ?? "Unknown Browser").slice(0, 200),
      ip:         ip.slice(0, 45),
      userId:     String(body.uid ?? "anonymous").slice(0, 50) || null,
      category:   String(body.category ?? "general").slice(0, 32),
      extra:      null,
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error: any) {
    // Never throw a 500 on the logger itself.
    console.error("[Critical Logging Failure]:", error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
