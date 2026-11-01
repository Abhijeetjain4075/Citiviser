import { NextRequest, NextResponse } from "next/server";
import { verifyBlog } from "@/lib/groq";
import { requireApiAuth } from "@/lib/auth";
import { captureMessage } from "@/lib/sentry";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";
import { rateLimitFailureResponse } from "@/lib/rateLimitResponse";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;
const VerifyPayloadSchema = z.object({
  title: z.string().trim().min(5).max(150),
  excerpt: z.string().trim().max(300).optional().or(z.literal("")),
  body: z.string().trim().min(100).max(30_000),
  category: z.string().trim().min(1).max(60),
});

export async function POST(req: NextRequest) {
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  const ip = getClientIP(req);
  const userLimit = await checkRateLimit({
    key: `verify-blog:user:${authResult.uid}`,
    max: 5,
    failClosed: true,
    windowMs: 60 * 60 * 1000,
  });
  const ipLimit = await checkRateLimit({
    key: `verify-blog:ip:${ip}`,
    max: 10,
    failClosed: true,
    windowMs: 60 * 60 * 1000,
  });
  const rateLimitResponse = rateLimitFailureResponse([userLimit, ipLimit], {
    limited: "AI review limit reached. Please try again later.",
    unavailable: "AI review protection is temporarily unavailable. Please retry shortly.",
  });
  if (rateLimitResponse) return rateLimitResponse;

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
  }
  if (!bounded.value || typeof bounded.value !== "object" || Array.isArray(bounded.value)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = VerifyPayloadSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", details: parsed.error.issues.map((issue) => issue.message) }, { status: 400 });
  }
  const data = parsed.data;

  try {
    const aiResult = await verifyBlog({
      title: data.title,
      excerpt: data.excerpt || "",
      body: data.body,
      category: data.category,
    });
    return NextResponse.json(aiResult, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch {
    // Do not put submitted titles or article text into monitoring metadata.
    await captureMessage("verify-blog: AI engine unavailable", "warning", { uid: authResult.uid });
    return NextResponse.json({
      approved: false,
      reason: "AI review is unavailable; this content requires manual review.",
      improvedExcerpt: data.excerpt || "",
      seoTitle: data.title,
      seoKeywords: [],
      scores: { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
}
