// Authenticated image-quality analysis for trusted Citiviser/CDN images.
// This analyzes visual suitability only; it does not verify a venue or identity.
import { NextRequest, NextResponse } from "next/server";
import { analyzeVenueImage } from "@/lib/groq";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { hasMatchingImageMime, isAllowedAnalysisImageUrl, sniffImageMime } from "@/lib/imageSource";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ImageRequestSchema = z.object({ imageUrl: z.string().trim().min(1).max(2048).url() }).strict();

async function downloadImageAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error("Image could not be fetched");

  const declaredMime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(declaredMime)) throw new Error("Unsupported image type");
  const declaredLength = response.headers.get("content-length");
  if (declaredLength && /^\d+$/.test(declaredLength) && Number(declaredLength) > MAX_IMAGE_BYTES) {
    throw new Error("Image too large");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_IMAGE_BYTES) {
        await reader.cancel().catch(() => undefined);
        throw new Error("Image too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total === 0) throw new Error("Image is empty");
  const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  const sniffedMime = sniffImageMime(bytes);
  if (!sniffedMime || !hasMatchingImageMime(bytes, declaredMime)) {
    throw new Error("Image signature does not match the declared media type.");
  }
  const base64 = bytes.toString("base64");
  return `data:${sniffedMime};base64,${base64}`;
}

export async function POST(req: NextRequest) {
  let caller;
  try {
    caller = await requireAuth();
  } catch {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimit({ key: `analyze-image:user:${caller.uid}`, max: 20, failClosed: true, windowMs: 60 * 60 * 1000 }),
    checkRateLimit({ key: `analyze-image:ip:${getClientIP(req)}`, max: 30, failClosed: true, windowMs: 60 * 60 * 1000 }),
  ]);
  const limit = !userLimit.allowed ? userLimit : !ipLimit.allowed ? ipLimit : null;
  if (limit) {
    return NextResponse.json({
      error: limit.backendUnavailable
        ? "Image review is temporarily unavailable."
        : "Image review limit reached. Please try again later.",
    }, {
      status: limit.backendUnavailable ? 503 : 429,
      headers: { "Retry-After": String(Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000))) },
    });
  }

  const mediaType = req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }

  const bounded = await readJsonWithinLimit(req, 4 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
  }
  const parsed = ImageRequestSchema.safeParse(bounded.value);
  if (!parsed.success) return NextResponse.json({ error: "A valid image URL is required." }, { status: 400 });

  const url = new URL(parsed.data.imageUrl);
  if (!isAllowedAnalysisImageUrl(url.toString())) {
    return NextResponse.json({ error: "Image URL must use an allowed HTTPS image host." }, { status: 403 });
  }

  try {
    const imageDataUrl = await downloadImageAsDataUrl(url.toString());
    const result = await analyzeVenueImage(imageDataUrl);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Image could not be safely retrieved or reviewed." }, { status: 422 });
  }
}
