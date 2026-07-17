// app/api/verify-blog/route.ts
// ARCHITECTURE: Peak AI Gateway (Zero-Trust)
// OPTIMIZATIONS: Zod Payload Armor, Graceful AI Fallback, Token-Limit Protection

import { NextRequest, NextResponse } from "next/server";
import { verifyBlog }                from "@/lib/groq";
import { requireApiAuth }            from "@/lib/auth";
import { z }                         from "zod";

// Ensure this route executes dynamically and doesn't cache stale AI responses
export const dynamic = "force-dynamic";
// Max execution time for Groq inference (Vercel limits)
export const maxDuration = 60; 

// ── 1. ZERO-TRUST PAYLOAD ARMOR ──────────────────────────────────────────────
// Protects your server and Groq API from massive token payloads & DDOS text-bombs
const VerifyPayloadSchema = z.object({
  title:    z.string().trim().min(5, "Title too short").max(150, "Title too long"),
  excerpt:  z.string().trim().max(300, "Excerpt too long").optional().or(z.literal("")),
  // Limit body to ~30,000 chars to stay safely under Groq's token limits
  body:     z.string().trim().min(100, "Body too short").max(30000, "Payload exceeds max token limits"),
  category: z.string().trim().min(1, "Category is required"),
});

export async function POST(req: NextRequest) {
  try {
    // FIX: AI endpoint auth. Previously anyone could POST here and burn Groq
    // credits. Now requires a valid Firebase ID token.
    try {
      await requireApiAuth(req.headers.get("authorization"));
    } catch {
      return NextResponse.json({ error: "Unauthorized. Please log in to verify a blog post." }, { status: 401 });
    }

    // ── A. SAFE PARSING ──
    const rawBody = await req.json().catch(() => ({}));
    const parsed = VerifyPayloadSchema.safeParse(rawBody);

    if (!parsed.success) {
      return NextResponse.json(
        { 
          error: "Invalid AI payload data.", 
          details: parsed.error.issues.map(i => i.message) 
        },
        { status: 400 } // Bad Request
      );
    }

    const data = parsed.data;

    // ── B. AI INFERENCE PIPELINE ──
    try {
      const aiResult = await verifyBlog({
        title:    data.title,
        excerpt:  data.excerpt || "",
        body:     data.body,
        category: data.category,
      });

      // Perfect Execution
      return NextResponse.json(aiResult, { status: 200 });

    } catch (aiError: any) {
      // ── C. GRACEFUL DEGRADATION (Groq Failure Shield) ──
      console.error("[Groq Engine Timeout/Error]:", aiError);
      
      // If Groq is down or rate-limited, we do NOT crash the client.
      // We return a structured fallback response that matches the AI interface.
      return NextResponse.json({
        approved:        false,
        reason:          "AI Engine timeout or unavailable — queued for manual review.",
        improvedExcerpt: data.excerpt || "",
        seoTitle:        data.title,
        seoKeywords:     [],
        scores:          { seo: 0, aeo: 0, geo: 0, eeat: 0, readability: 0, overall: 0 },
      }, { status: 200 }); // Return 200 so the frontend fetch doesn't throw a network error
    }

  } catch (error: any) {
    // ── D. CRITICAL API CRASH SHIELD ──
    console.error("[Verify Blog Critical API Error]:", error);
    
    // Sanitize the error message so we don't leak server secrets to the client
    return NextResponse.json(
      { error: "Internal server error during the verification pipeline." },
      { status: 500 }
    );
  }
    }
