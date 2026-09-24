// app/api/analyze-image/route.ts — Multimodal venue image analysis
// ─────────────────────────────────────────────────────────────────────────────
// Upgraded Features:
//   ✅ Firebase Auth Protection: Rejects requests from non-logged-in users.
//   ✅ Domain Whitelisting: Only accepts images from approved storage buckets.
//   ✅ Pre-flight Security: Verifies file size (<10MB) and type (image/*).
//   ✅ Detailed Error Logging: For easier dashboard debugging.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse } from "next/server";
import { analyzeVenueImage }         from "@/lib/groq";
import { requireAuth }                 from "@/lib/auth";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// ── Configuration ─────────────────────────────────────────────────────────────
// Exact-host allowlist. FIX: the previous `hostname.endsWith(domain)` match
// allowed attacker domains like `evil-firebasestorage.googleapis.com` to
// pass. Hostnames must now match exactly (or be a direct subdomain of an
// entry prefixed with a dot).
const ALLOWED_DOMAINS = [
  "firebasestorage.googleapis.com",
  "res.cloudinary.com",
  "citiviser.vercel.app"
];
const MAX_FILE_SIZE_MB = 10;
const MAX_PER_HOUR     = 30; // authenticated per-IP AI budget

function isHostAllowed(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return ALLOWED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export async function POST(req: NextRequest) {
  try {
    // ── 1. Authentication Check ───────────────────────────────────────────────
    try {
      await requireAuth();
    } catch {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }

    // ── 1b. Per-IP rate limit (AI cost control) ──────────────────────────────
    const rl = await checkRateLimit({ key: `analyze-image:${getClientIP(req)}`, max: MAX_PER_HOUR, failClosed: true, windowMs: 60 * 60 * 1000 });
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit reached. Please try again later." }, { status: 429 });
    }

    // ── 2. Request Parsing ────────────────────────────────────────────────────
    const body = await req.json().catch(() => ({}));
    const { imageUrl } = body as { imageUrl?: string };

    if (!imageUrl || typeof imageUrl !== "string") {
      return NextResponse.json({ error: "Valid imageUrl is required." }, { status: 400 });
    }

    // ── 3. URL Validation (protocol + exact-host allowlist) ───────────────────
    let urlObj: URL;
    try {
      urlObj = new URL(imageUrl);
    } catch {
      return NextResponse.json({ error: "Malformed image URL." }, { status: 400 });
    }
    if (urlObj.protocol !== "https:") {
      return NextResponse.json({ error: "Only https image URLs are allowed." }, { status: 400 });
    }
    if (!isHostAllowed(urlObj.hostname)) {
      return NextResponse.json({
        error: "Security Block: Image domain not allowed."
      }, { status: 403 });
    }

    // ── 4. Pre-flight Network Check ───────────────────────────────────────────
    // Check headers to ensure the file is actually an image and under 10MB
    try {
      const headRes = await fetch(imageUrl, { method: "HEAD" });
      if (headRes.ok) {
        const contentType = headRes.headers.get("content-type");
        const contentLength = headRes.headers.get("content-length");

        if (contentType && !contentType.startsWith("image/")) {
          return NextResponse.json({ error: "URL does not point to a valid image file." }, { status: 400 });
        }
        
        if (contentLength && parseInt(contentLength) > MAX_FILE_SIZE_MB * 1024 * 1024) {
          return NextResponse.json({ 
            error: `Image exceeds the ${MAX_FILE_SIZE_MB}MB size limit.` 
          }, { status: 400 });
        }
      }
    } catch (e: any) {
      // If HEAD request fails due to CDN restrictions, we log it but still try the analysis
      console.warn("Pre-flight image check skipped due to network policy.");
    }

    // ── 5. AI Execution ───────────────────────────────────────────────────────
    const result = await analyzeVenueImage(imageUrl);
    return NextResponse.json(result);

  } catch (err) {
    console.error("[Image Analysis Error]:", err);
    return NextResponse.json({ error: "Internal analysis failure" }, { status: 500 });
  }
  }



