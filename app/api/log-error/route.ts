// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Postgres (was: Firebase Admin).
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { createErrorLog } from "@/db/repo/notifications";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LogPayloadSchema = z.object({
  message: z.string().max(500).optional(),
  stack: z.string().max(2_000).optional(),
  url: z.string().max(300).optional(),
  category: z.enum(["general", "booking", "payment", "venue", "auth", "ui"]).optional(),
}).strip();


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
    const parsedBody = await readJsonWithinLimit(req, 32 * 1024);
    if (!parsedBody.ok) {
      return NextResponse.json({ ok: false }, { status: parsedBody.status });
    }
    const parsed = LogPayloadSchema.safeParse(parsedBody.value);
    if (!parsed.success) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const body = parsed.data;
    const category = body.category ?? "general";
    // PII minimization: store a non-reversible IP hash prefix, not the raw IP.
    const { createHash } = await import("crypto");
    const ipHash = createHash("sha256").update(ip).digest("hex").slice(0, 16);

    await createErrorLog({
      message:    String(body.message ?? "Unknown frontend error").slice(0, 500),
      stack:      String(body.stack   ?? "").slice(0, 2000) || null,
      url:        String(body.url     ?? req.headers.get("referer") ?? "Unknown URL").slice(0, 300),
      userAgent:  (req.headers.get("user-agent") ?? "Unknown Browser").slice(0, 200),
      ip:         `hash:${ipHash}`,
      // Never trust client-supplied UID telemetry as an identity proof.
      // These are unauthenticated best-effort reports, so attribution is null.
      userId:     null,
      category,
      extra:      null,
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error: any) {
    // Never throw a 500 on the logger itself.
    console.error("[Critical Logging Failure]:", error);
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
