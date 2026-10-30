// app/api/log-error/route.ts
// ─────────────────────────────────────────────────────────────────────────────
// Securely logs frontend crashes into Postgres (was: Firebase Admin).
// ─────────────────────────────────────────────────────────────────────────────
import { NextRequest, NextResponse } from "next/server";
import { createErrorLog } from "@/db/repo/notifications";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";
import {
  hashTelemetryIp,
  sanitizeTelemetryPath,
  sanitizeTelemetryText,
} from "@/lib/errorTelemetry";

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
  const rl = await checkRateLimit({
    key: `log-error:${ip}`,
    max: 30,
    windowMs: 10 * 60 * 1000,
    failClosed: true,
  });
  if (!rl.allowed) {
    // Telemetry is best-effort: drop it rather than writing unbounded data if
    // either the request quota is exhausted or its backing store is unavailable.
    return NextResponse.json({ ok: false, dropped: true }, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ ok: false }, {
      status: 415,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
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
    // PII minimization: redact diagnostic text and remove URL query strings
    // before persistence. IP attribution is optional and uses a dedicated
    // keyed HMAC; raw or unkeyed IPs are never stored.
    await createErrorLog({
      message:    sanitizeTelemetryText(body.message ?? "Unknown frontend error", 500),
      stack:      sanitizeTelemetryText(body.stack ?? "", 2000) || null,
      url:        sanitizeTelemetryPath(body.url ?? req.headers.get("referer")),
      userAgent:  sanitizeTelemetryText(req.headers.get("user-agent") ?? "Unknown Browser", 200),
      ip:         hashTelemetryIp(ip),
      // Never trust client-supplied UID telemetry as an identity proof.
      // These are unauthenticated best-effort reports, so attribution is null.
      userId:     null,
      category,
      extra:      null,
    });

    return NextResponse.json({ ok: true, message: "Error securely logged." });
  } catch (error: unknown) {
    // Telemetry must not recurse; raw driver errors may include SQL and PII.
    console.warn("[log-error] persistence failed; report dropped.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json({ ok: false }, {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  }
}
