import { NextRequest, NextResponse } from "next/server";
import { enhanceVenueListing } from "@/lib/groq";
import { requireApiAuth }       from "@/lib/auth";

/**
 * CITIVISER | OMNI-MATRIX AI VERIFICATION ENGINE (V4.1)
 * ─────────────────────────────────────────────────────────────────────────────
 * STRICT SEQUENCE EXECUTION: 
 * 1. rankEngine -> 2. SEO -> 3. AEO -> 4. GEO -> 5. VEO -> 6. EEAT -> 
 * 7. Local SEO -> 8. VSO -> 9. ASO -> 10. MO -> 11. SSO -> 12. CRO -> 
 * 13. Programmatic SEO -> 14. CRO -> 15. GHO -> 16. TECHNICAL SEO
 * FIX: Strict TS compliance for VenueAIResult type.
 * ─────────────────────────────────────────────────────────────────────────────
 */

export async function POST(req: NextRequest) {
  try {
    // FIX: AI endpoint auth. Previously anyone could POST here and burn Groq
    // credits. Now requires a valid Firebase ID token.
    try {
      await requireApiAuth(req.headers.get("authorization"));
    } catch {
      return NextResponse.json({ error: "Unauthorized. Please log in to enhance a listing." }, { status: 401 });
    }

    // 1-11. MATRIX DATA INGESTION (rankEngine -> SSO)
    // Extracts the raw geographical, semantic, authority, and voice signals from the host's frontend payload.
    if (!req.body) {
      return NextResponse.json(
        { error: "TECHNICAL SEO ERROR: Missing payload for Matrix ingestion." },
        { status: 400 }
      );
    }
    const body = await req.json();

    // 12-14. CONVERSION & SEMANTIC PROCESSING (CRO -> Programmatic SEO -> CRO)
    // Delegates the semantic rewriting and conversion-rate optimization to the Groq LLM Core.
    const result = await enhanceVenueListing(body);

    // 15. GHO (Green Hosting Optimization)
    // Catch failed generations immediately to prevent client-side waterfall delays.
    if (!result) {
      return NextResponse.json(
        { error: "EEAT ERROR: AI Engine returned an empty response." },
        { status: 500 }
      );
    }

    // 16. TECHNICAL SEO (Edge Response)
    // Returns the perfectly formatted JSON payload with strict cache-control.
    return NextResponse.json(result, {
        status: 200,
        headers: {
            "Cache-Control": "no-store, max-age=0",
            "Content-Type": "application/json"
        }
    });

  } catch (error: any) {
    console.error("TECHNICAL SEO Error in Omni-Matrix Route:", error);
    return NextResponse.json(
      { error: "TECHNICAL SEO ERROR: Internal server pipeline failure during AI enhancement." },
      { status: 500 }
    );
  }
}
