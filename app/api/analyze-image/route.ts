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
import { adminAuth }                 from "@/lib/firebaseAdmin"; 

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// ── Configuration ─────────────────────────────────────────────────────────────
// Add your specific storage domains here to prevent API abuse
const ALLOWED_DOMAINS = [
  "firebasestorage.googleapis.com", 
  "res.cloudinary.com",             
  "citiviser.vercel.app"            
];
const MAX_FILE_SIZE_MB = 10;

export async function POST(req: NextRequest) {
  try {
    // ── 1. Authentication Check ───────────────────────────────────────────────
    // Protects your API credits by ensuring only logged-in hosts can trigger Groq
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    try {
      await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json({ error: "Invalid or expired session token." }, { status: 401 });
    }

    // ── 2. Request Parsing ────────────────────────────────────────────────────
    const body = await req.json().catch(() => ({}));
    const { imageUrl } = body as { imageUrl?: string };

    if (!imageUrl || typeof imageUrl !== "string") {
      return NextResponse.json({ error: "Valid imageUrl is required." }, { status: 400 });
    }

    // ── 3. Domain Whitelisting ────────────────────────────────────────────────
    let urlObj: URL;
    try { 
      urlObj = new URL(imageUrl); 
    } catch { 
      return NextResponse.json({ error: "Malformed image URL." }, { status: 400 }); 
    }

    const isDomainAllowed = ALLOWED_DOMAINS.some(domain => urlObj.hostname.endsWith(domain));
    if (!isDomainAllowed) {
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

  } catch (err: any) {
    console.error("[Image Analysis Error]:", err);
    const message = err instanceof Error ? err.message : "Internal analysis failure";
    return NextResponse.json({ error: message }, { status: 500 });
  }
  }



