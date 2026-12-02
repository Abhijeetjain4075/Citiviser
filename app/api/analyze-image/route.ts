// Authenticated image-quality analysis for trusted Citiviser/CDN images.
// This analyzes visual suitability only; it does not verify a venue or identity.
import { NextRequest, NextResponse } from "next/server";
import { analyzeVenueImage } from "@/lib/groq";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";
import { rateLimitFailureResponse } from "@/lib/rateLimitResponse";
import { isAllowedImageHost } from "@/lib/imageHosts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Hosts come from lib/imageHosts.ts. `includeSiteHost` accepts the deployment's
// own canonical origin (getBaseUrl()), which is what the previous hard-coded
// "citiviser.vercel.app" entry was standing in for — that literal meant every
// analysis request 422'd on a custom domain or preview hostname.
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ImageRequestSchema = z.object({ imageUrl: z.string().trim().min(1).max(2048).url() }).strict();
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function isHostAllowed(hostname: string): boolean {
  return isAllowedImageHost(hostname, { includeSiteHost: true });
}

async function downloadImageAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error("Image could not be fetched");

  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(mime)) throw new Error("Unsupported image type");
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
  const base64 = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("base64");
  return `data:${mime};base64,${base64}`;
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
  const rateLimitResponse = rateLimitFailureResponse([userLimit, ipLimit], {
    limited: "Image review limit reached. Please try again later.",
    unavailable: "Image review protection is temporarily unavailable. Please retry shortly.",
  });
  if (rateLimitResponse) return rateLimitResponse;

  const bounded = await readJsonWithinLimit(req, 4 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
  }
  const parsed = ImageRequestSchema.safeParse(bounded.value);
  if (!parsed.success) return NextResponse.json({ error: "A valid image URL is required." }, { status: 400 });

  const url = new URL(parsed.data.imageUrl);
  if (
    url.protocol !== "https:" ||
    !isHostAllowed(url.hostname) ||
    (url.port !== "" && url.port !== "443") ||
    url.username !== "" || url.password !== "" || url.hash !== ""
  ) {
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
