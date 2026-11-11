// app/api/agent-search/route.ts — Citiviser Agentic Venue Search
// ─────────────────────────────────────────────────────────────────────────────
// ARCHITECTURE: Professional Composite Ranking & AI Intent Parsing
// Upgraded Features:
//   ✅ Local Type Immunity: AgentVenue extension prevents global schema mismatch crashes.
//   ✅ Composite Ranking: Balances top venues with new venues to solve the "Cold Start" problem.
//   ✅ Smart Fallback Logic: Drops the category filter if the initial search is too strict.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse }        from "next/server";
import { agentPlanSearch, agentRankVenues } from "@/lib/groq";
import type { VenueContext }                from "@/lib/groq";
import { checkRateLimit, getClientIP }      from "@/lib/rateLimit";
import type { PublicVenue }                 from "@/db/repo/venues";
import { z }                                  from "zod";
import { readJsonWithinLimit }                from "@/lib/requestBody";
import { rateLimitFailureResponse }            from "@/lib/rateLimitResponse";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  // FIX P1-1 + MED-5: Distributed rate limiting — 30 searches per hour per IP.
  const rl = await checkRateLimit({ key: `agent-search:${getClientIP(req)}`, max: 30, failClosed: true, windowMs: 60 * 60 * 1000 });
  const rateLimitResponse = rateLimitFailureResponse([rl], {
    limited: "Rate limit reached. Please wait before searching again.",
    unavailable: "Search protection is temporarily unavailable. Please retry shortly.",
  });
  if (rateLimitResponse) return rateLimitResponse;
  try {
    const bounded = await readJsonWithinLimit(req, 16 * 1024);
    if (!bounded.ok) return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
    const parsed = z.object({ query: z.string().trim().min(1).max(1200) }).strict().safeParse(bounded.value);
    if (!parsed.success) return NextResponse.json({ error: "Search query must be between 1 and 1200 characters." }, { status: 400 });
    const query = parsed.data.query;

    // ── Step 1: Agent parses intent into a structured plan ────────────────
    const plan = await agentPlanSearch(query);

    // ── Step 2: Postgres query (was Firestore) ─────────────────────
    const { listPublicVenues } = await import("@/db/repo/venues");
    let venues: PublicVenue[] = await listPublicVenues({
      city:         plan.city ?? undefined,
      propertyType: plan.category ?? undefined,
      limit:        30,
    });

    // SMART FALLBACK: if too strict, drop the category
    if (venues.length === 0 && plan.city && plan.category) {
      console.warn(`[Agent Search] 0 results for ${plan.category} in ${plan.city}. Running fallback query...`);
      venues = await listPublicVenues({ city: plan.city, limit: 30 });
      plan.category = "";
    }

                                                                       
    // The public projection does not contain booking counts or reviewed
    // ratings. Rank only by source-backed featured status, then listing age.
    // The repository already orders newest first; this keeps that order stable
    // within each featured tier without manufacturing engagement metrics.
    venues.sort((a, b) =>
      Number(b.featured) - Number(a.featured) ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    // ── Step 4: Server-side capacity and budget filters ────────────────────
    if (plan.minCapacity > 0) {
      venues = venues.filter(v => (Number(v.maxGuestCapacity ?? v.minGuestCapacity ?? 0)) >= plan.minCapacity);
    }
    
    // Treat the requested budget as a hard ceiling. Unknown/unlisted prices cannot
    // be represented as free or as confirmed budget matches.
    if (plan.maxBudget > 0 && plan.maxBudget < 999_999_999) {
      venues = venues.filter(v => {
        const price = Number(v.price);
        return Number.isFinite(price) && price > 0 && price <= plan.maxBudget;
      });
    }
        // ── Step 5: Strict Mapping to VenueContext (100% Crash-Proof) ─────────
    // We slice the top 15 results to save on Groq AI token costs
    const venueContexts: VenueContext[] = venues.slice(0, 15).map(v => ({
      id:               v.id,
      propertyName:     String(v.propertyName || "Unnamed Venue"),
      category:         String(v.category || "Venue Space"),
      city:             String(v.city || "Location not provided"),
      price:            v.price ?? null,
      
      minGuestCapacity: Number(v.minGuestCapacity ?? 0),
      maxGuestCapacity: Number(v.maxGuestCapacity ?? v.minGuestCapacity ?? 0),
      
      amenities:        Array.isArray(v.amenities) ? v.amenities : [],
      description:      String(v.description || "A published venue listing; confirm details with the host."),
      rating:           v.rating,
      bookingCount:     null,
      slug:             String(v.slug || v.id),
    }));

    // ── Step 6: Agent ranks and recommends autonomously ───────────────────
    const result = await agentRankVenues(venueContexts, plan);

    return NextResponse.json(result);

  } catch (err: unknown) {
    console.error("[Agent Search Error]:", err);
    return NextResponse.json({ error: "Search failed. Please try again." }, { status: 500 });
  }
                               }
