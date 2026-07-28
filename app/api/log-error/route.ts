// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Firebase Admin for the developers.
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { adminDb }                   from "@/lib/firebaseAdmin";

export const dynamic = "force-dynamic";

// FIX: In-memory per-IP rate limit. 30 reports per 10 minutes per IP — enough
// for genuine error storms (e.g., a chunk-load loop firing repeatedly) but
// blocks an attacker spamming Firestore with bogus error reports. Note: this
// is per-instance on Vercel; for a hardened distributed limit, swap in
// Upstash/Redis or a Firestore counter with TTL.
const RATE_LIMIT_MAX  = 30;
const RATE_LIMIT_MS   = 10 * 60 * 1000;
const rateLimitStore  = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const rec = rateLimitStore.get(ip);
  if (!rec || now > rec.resetAt) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + RATE_LIMIT_MS });
    return true;
  }
  if (rec.count >= RATE_LIMIT_MAX) return false;
  rec.count++;
  return true;
}

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  if (!checkRateLimit(ip)) {
    // FIX: returning 200 (not 429) so an over-eager client doesn't break the
    // user's experience; the error just isn't persisted.
    return NextResponse.json({ ok: true, rateLimited: true });
  }

  try {
    const body = await req.json().catch(() => ({}));

    // Securely push the error to the database
    await adminDb.collection("errorLogs").add({
      message:   String(body.message ?? "Unknown frontend error").slice(0, 500),
      stack:     String(body.stack   ?? "No stack trace").slice(0, 2000),
      url:       String(body.url     ?? req.headers.get("referer") ?? "Unknown URL").slice(0, 300),
      uid:       String(body.uid     ?? "anonymous").slice(0, 50),
      userAgent: String(req.headers.get("user-agent") ?? "Unknown Browser").slice(0, 200),
      ip:        ip.slice(0, 45), // IPv6 max length; helps correlate error storms
      category:  String(body.category ?? "unknown").slice(0, 32),
      timestamp: new Date().toISOString(),
      resolved:  false
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error: any) {
    // 🚨 CRITICAL: Never throw a 500 error on the logger itself!
    // If the logger fails, just fail silently so it doesn't break the user's screen.
    console.error("[Critical Logging Failure]:", error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
