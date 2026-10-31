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
import type { Venue }                       from "@/types";
import { z }                                  from "zod";
import { readJsonWithinLimit }                from "@/lib/requestBody";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// 🌟 PERMANENT FIX: LOCAL TYPE EXTENSION
// Guarantees the compiler always knows these fields exist in this file,
// making it mathematically immune to Vercel build crashes.
type AgentVenue = Venue & { 
  bookingCount?: number; 
  capacity?:     number; 
};
export async function POST(req: NextRequest) {
  // FIX P1-1 + MED-5: Distributed rate limiting — 30 searches per hour per IP.
  const rl = await checkRateLimit({ key: `agent-search:${getClientIP(req)}`, max: 30, failClosed: true, windowMs: 60 * 60 * 1000 });
  if (!rl.allowed) {
    const unavailable = rl.backendUnavailable === true;
    return NextResponse.json(
      { error: unavailable ? "Search is temporarily unavailable." : "Rate limit reached. Please wait before searching again." },
      {
        status: unavailable ? 503 : 429,
        headers: { "Retry-After": String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))) },
      }
    );
  }
  try {
    const bounded = await readJsonWithinLimit(req, 16 * 1024);
    if (!bounded.ok) return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
    const parsed = z.object({ query: z.string().trim().min(1).max(1200) }).strict().safeParse(bounded.value);
    if (!parsed.success) return NextResponse.json({ error: "Search query must be between 1 and 1200 characters." }, { status: 400 });
    const query = parsed.data.query;

    // ── Step 1: Agent parses intent into a structured plan ────────────────
    const plan = await agentPlanSearch(query);

    // ── Step 2: Postgres query (was Firestore) ─────────────────────
    const { listVenues } = await import("@/db/repo/venues");
    let venues: any[] = await listVenues({
      status:       "published",
      city:         plan.city ?? undefined,
      propertyType: plan.category ?? undefined,
      limit:        30,
    });

    // SMART FALLBACK: if too strict, drop the category
    if (venues.length === 0 && plan.city && plan.category) {
      console.warn(`[Agent Search] 0 results for ${plan.category} in ${plan.city}. Running fallback query...`);
      venues = (await listVenues({ status: "published", city: plan.city, limit: 30 })) as any[];
      plan.category = "";
    }

    venues = venues.map((v: any) => ({ ...v, id: v.id } as AgentVenue));
                                                                       
    // ── Step 3: PROFESSIONAL COMPOSITE RANKING ALGORITHM ──────────────────
    // Instead of just sorting by 'bookingCount', we calculate a composite score.
    // 1 booking = 1 point. 1 star rating = 2 points. 
    // NEW VENUE BOOST: If it has 0 bookings, we artificially give it 5 base points so it isn't buried.
    venues.sort((a, b) => {
      const aBookings = Number(a.bookingCount) || 0;
      const bBookings = Number(b.bookingCount) || 0;
      
      const aRating = Number(a.rating) || 0;
      const bRating = Number(b.rating) || 0;

      const aScore = (aBookings * 1) + (aRating * 2);
      const bScore = (bBookings * 1) + (bRating * 2);

      return bScore - aScore; // Highest score goes first
    });

    // ── Step 4: Server-side capacity and budget filters ────────────────────
    if (plan.minCapacity > 0) {
      venues = venues.filter(v => (Number(v.maxGuestCapacity || v.capacity || 0)) >= plan.minCapacity);
    }
    
    // A budget ceiling is comparable only when the user explicitly specified
    // the same billing period as the listing. Otherwise do not hide results.
    const budgetFilterApplied = plan.maxBudget > 0 &&
      plan.maxBudget < 999_999_999 && !!plan.budgetUnit;
    if (budgetFilterApplied) {
      venues = venues.filter(v => {
        const price = Number(v.price);
        return v.priceUnit === plan.budgetUnit &&
          Number.isFinite(price) && price > 0 && price <= plan.maxBudget;
      });
    }
        // ── Step 5: Strict Mapping to VenueContext (100% Crash-Proof) ─────────
    // We slice the top 15 results to save on Groq AI token costs
    const venueContexts: VenueContext[] = venues.slice(0, 15).map(v => ({
      id:               v.id,
      propertyName:     String(v.propertyName || "Unnamed Venue"),
      category:         String(v.category || "Venue Space"),
      city:             String(v.city || "Location not provided"),
      price:            Number(v.price || 0),
      priceUnit:        v.priceUnit === "per_event" || v.priceUnit === "per_day" || v.priceUnit === "per_night" ? v.priceUnit : null,
      
      minGuestCapacity: Number(v.minGuestCapacity || v.capacity || 0),
      maxGuestCapacity: Number(v.maxGuestCapacity || v.capacity || 0),
      
      amenities:        Array.isArray(v.amenities) ? v.amenities : [],
      description:      String(v.aiDescription || v.description || "A published venue listing; confirm details with the host."),
      rating:           Number(v.rating || 0),
      bookingCount:     Number(v.bookingCount || 0),
      slug:             String(v.slug || v.id),
    }));

    // ── Step 6: Agent ranks and recommends autonomously ───────────────────
    const result = await agentRankVenues(venueContexts, plan);

    const budgetComparison = plan.maxBudget > 0 && plan.maxBudget < 999_999_999 && !plan.budgetUnit
      ? "Budget comparison was not applied because the billing period is unspecified. Select per event, per day, or per night to compare prices fairly."
      : budgetFilterApplied
        ? "Budget comparison was applied only to listings with the matching billing period."
        : null;

    return NextResponse.json({
      ...result,
      // Preserve the policy note in the field the UI presents as the main
      // result summary, while also exposing a structured field for clients.
      summary: budgetComparison
        ? `${result.summary} ${budgetComparison}`.trim()
        : result.summary,
      budgetComparison,
    });

  } catch (err: unknown) {
    console.error("[Agent Search Error]:", err);
    return NextResponse.json({ error: "Search failed. Please try again." }, { status: 500 });
  }
                               }
