// Authenticated image-quality analysis for trusted Citiviser/CDN images.
// This analyzes visual suitability only; it does not verify a venue or identity.
import { NextRequest, NextResponse } from "next/server";
import { analyzeVenueImage } from "@/lib/groq";
import { requireAuth } from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { z } from "zod";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_DOMAINS = [
  "firebasestorage.googleapis.com",
  "res.cloudinary.com",
  "citiviser.vercel.app",
];
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ImageRequestSchema = z.object({ imageUrl: z.string().trim().min(1).max(2048).url() }).strict();
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function isHostAllowed(hostname: string): boolean {
  // poka-yoke: only the exact configured origins are trusted. A suffix match
  // would also accept attacker-controlled hosts such as evil.res.cloudinary.com.
  const host = hostname.toLowerCase().replace(/\\.$/, "");
  return ALLOWED_DOMAINS.includes(host);
}

function sniffImageMime(bytes: Uint8Array): string | null {
  // Content-Type is user/provider controlled metadata; verify the binary
  // signature before forwarding the payload to the vision model.
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 6 &&
    String.fromCharCode(...bytes.slice(0, 6)).match(/^GIF8[79]a$/)
  ) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

async function downloadImageAsDataUrl(url: string): Promise<string> {
  const response = await fetch(url, {
    method: "GET",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error("Image could not be fetched");

  const declaredMime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.has(declaredMime)) throw new Error("Unsupported image type");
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
  if (!sniffedMime || sniffedMime !== declaredMime) {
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
