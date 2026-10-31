import { NextRequest, NextResponse } from "next/server";
import { verifyBlog } from "@/lib/groq";
import { requireApiAuth } from "@/lib/auth";
import { captureMessage } from "@/lib/sentry";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_BYTES = 64 * 1024;
const VerifyPayloadSchema = z.object({
  title: z.string().trim().min(5).max(150),
  excerpt: z.string().trim().max(300).optional().or(z.literal("")),
  body: z.string().trim().min(100).max(30_000),
  category: z.string().trim().min(1).max(60),
}).strict();

export async function POST(req: NextRequest) {
  const authResult = await requireApiAuth(req);
  if (authResult instanceof Response) return authResult;

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, {
      status: 415,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const ip = getClientIP(req);
  let userLimit;
  let ipLimit;
  try {
    [userLimit, ipLimit] = await Promise.all([
      checkRateLimit({
        key: `verify-blog:user:${authResult.uid}`,
        max: 5,
        failClosed: true,
        windowMs: 60 * 60 * 1000,
      }),
      checkRateLimit({
        key: `verify-blog:ip:${ip}`,
        max: 10,
        failClosed: true,
        windowMs: 60 * 60 * 1000,
      }),
    ]);
  } catch {
    return NextResponse.json({ error: "AI review is temporarily unavailable." }, {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const limit = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (limit) {
    const unavailable = limit.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable
        ? "AI review is temporarily unavailable."
        : "AI review limit reached. Please try again later.",
    }, {
      status: unavailable ? 503 : 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))),
      },
    });
  }

  const bounded = await readJsonWithinLimit(req, MAX_BODY_BYTES);
  if (!bounded.ok) {
    return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status, headers: { "Cache-Control": "no-store" } });
  }
  if (!bounded.value || typeof bounded.value !== "object" || Array.isArray(bounded.value)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  const parsed = VerifyPayloadSchema.safeParse(bounded.value);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", details: parsed.error.issues.map((issue) => issue.message) }, { status: 400, headers: { "Cache-Control": "no-store" } });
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
