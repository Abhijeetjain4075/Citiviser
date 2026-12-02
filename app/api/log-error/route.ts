// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Postgres (was: Firebase Admin).
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { createErrorLog } from "@/db/repo/notifications";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { getOptionalCaller } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const ip = getClientIP(req);
  // FIX: checkRateLimit is async (Postgres-backed) — the missing await made
  // `!Promise` always false and the limit never enforced. Unauthenticated
  // error-log writes are also size-capped below.
  // failClosed: every other route in this codebase passes it. Without it a
  // limiter outage silently removed the cap on unauthenticated writes.
  const rl = await checkRateLimit({
    key: `log-error:${ip}`,
    max: 30,
    windowMs: 10 * 60 * 1000,
    failClosed: true,
  });
  if (!rl.allowed) {
    // Returning 200 so an over-eager client doesn't break the user's experience.
    return NextResponse.json({ ok: true, rateLimited: true });
  }

  try {
    const parsedBody = await readJsonWithinLimit(req, 32 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json({ ok: false }, { status: parsedBody.status });
    }
    if (!parsedBody.value || typeof parsedBody.value !== "object" || Array.isArray(parsedBody.value)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const body = parsedBody.value as Record<string, unknown>;

    // Attribute the entry only to a VERIFIED session. The previous code stored
    // a client-supplied `body.uid`, which let anyone attach bogus error records
    // to any account id they could guess or copy from a public page.
    let verifiedUid: string | null = null;
    try {
      const caller = await getOptionalCaller();
      verifiedUid = caller?.uid ?? null;
    } catch {
      verifiedUid = null;
    }
    const allowedCategories = new Set(["general", "booking", "payment", "venue", "auth", "ui"]);
    const rawCategory = String(body.category ?? "general").slice(0, 32);
    const category = allowedCategories.has(rawCategory) ? rawCategory : "general";
    // PII minimization: store a non-reversible IP hash prefix, not the raw IP.
    const { createHash } = await import("crypto");
    const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 16);

    await createErrorLog({
      message:    String(body.message ?? "Unknown frontend error").slice(0, 500),
      stack:      String(body.stack   ?? "").slice(0, 2000) || null,
      url:        String(body.url     ?? req.headers.get("referer") ?? "Unknown URL").slice(0, 300),
      userAgent:  (req.headers.get("user-agent") ?? "Unknown Browser").slice(0, 200),
      ip:         `hash:${ipHash}`,
      userId:     verifiedUid,
      category,
      extra:      undefined,
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error: unknown) {
    // Never throw a 500 on the logger itself.
    console.error("[Critical Logging Failure]:", error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
