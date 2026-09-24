// app/api/verify-blog/route.ts — AI blog verification gateway
// Hardened: Firebase ID token auth, zod payload validation, body size cap,
// graceful AI degradation, real Sentry error reporting.

import { NextRequest, NextResponse } from "next/server";
import { verifyBlog }                from "@/lib/groq";
import { requireApiAuth }            from "@/lib/auth";
import { captureException, captureMessage } from "@/lib/sentry";
import { z }                         from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024; // 64 KB

const VerifyPayloadSchema = z.object({
  title:    z.string().trim().min(5).max(150),
  excerpt:  z.string().trim().max(300).optional().or(z.literal("")),
  body:     z.string().trim().min(100).max(30_000),
  category: z.string().trim().min(1).max(60),
});

export async function POST(req: NextRequest) {
  // 1. Auth — Firebase ID token verification
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  // 2. Body size cap (defence against DoS / token-bomb payloads)
  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  try {
    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const parsed = VerifyPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payload", details: parsed.error.issues.map((i) => i.message) },
        { status: 400 }
      );
    }
    const data = parsed.data;

    try {
      const aiResult = await verifyBlog({
        title:    data.title,
        excerpt:  data.excerpt || "",
        body:     data.body,
        category: data.category,
      });
      return NextResponse.json(aiResult, { status: 200 });
    } catch (aiError) {
      // Graceful degradation — never crash the client on AI downtime.
      await captureMessage("verify-blog: AI engine unavailable", "warning", {
        uid: authResult.uid,
        title: data.title,
      });
      return NextResponse.json({
        approved:        false,
        reason:          "AI Engine timeout or unavailable — queued for manual review.",
        improvedExcerpt: data.excerpt || "",
        seoTitle:        data.title,
        seoKeywords:     [],
        scores:          { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
      }, { status: 200 });
    }
  } catch (err) {
    await captureException(err, { route: "verify-blog", uid: authResult.uid });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
