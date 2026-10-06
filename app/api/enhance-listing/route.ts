import { NextRequest, NextResponse } from "next/server";
import { enhanceVenueListing } from "@/lib/groq";
import { requireApiAuth }       from "@/lib/auth";
import { captureException }     from "@/lib/sentry";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { captureMessage }       from "@/lib/sentry";\nimport { readJsonWithinLimit } from "@/lib/requestBody";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * CITIVISER | OMNI-MATRIX AI ENHANCEMENT ENGINE
 * ─────────────────────────────────────────────────────────────────────────────
 * Hardened version:
 *   • Firebase ID token auth (was unauthed → anyone could burn Groq credits)
 *   • JSON-body parsed with size cap (defence against DoS)
 *   • Real error reporting via Sentry
 *   • No stack traces leaked in 5xx responses
 */

const MAX_BODY_BYTES = 64 * 1024; // 64 KB

export async function POST(req: NextRequest) {
  const rl = await checkRateLimit({ key: `enhance:${getClientIP(req)}`, max: 20, windowMs: 60 * 60 * 1000, failClosed: true });
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit reached. Please try again later." }, { status: 429 });
  }
  // 1. Auth — verified Supabase session claims.
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  // 2. Body size cap (defence against DoS / oversized payloads).
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  try {
    // 3. Parse body
    if (!req.body) {
      return NextResponse.json({ error: "Missing request body" }, { status: 400 });
    }
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    // 4. Hand off to the AI engine.
    const result = await enhanceVenueListing(body);

    if (!result) {
      await captureMessage("enhance-listing: empty AI response", "warning", { uid: authResult.uid });
      return NextResponse.json({ error: "AI engine returned an empty response" }, { status: 502 });
    }

    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "Content-Type": "application/json",
      },
    });
  } catch (err) {
    await captureException(err, { route: "enhance-listing", uid: authResult.uid });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
