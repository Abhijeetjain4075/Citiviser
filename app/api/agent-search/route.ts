// app/api/agent-search/route.ts — Citiviser Agentic Venue Search
// ─────────────────────────────────────────────────────────────────────────────
// ARCHITECTURE: Professional Composite Ranking & AI Intent Parsing
// Upgraded Features:
//   ✅ Local Type Immunity: AgentVenue extension prevents global schema mismatch crashes.
//   ✅ Composite Ranking: Balances top venues with new venues to solve the "Cold Start" problem.
//   ✅ Smart Fallback Logic: Drops the category filter if the initial search is too strict.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse }        from "next/server";
import { adminDb }                          from "@/lib/firebaseAdmin";
import { agentPlanSearch, agentRankVenues } from "@/lib/groq";
import type { VenueContext }                from "@/lib/groq";
import type { Venue }                       from "@/types";

// FIX P1-1: Rate limiting for open AI endpoint (30 searches/hour per IP)
interface RateLimitRecord { count: number; resetAt: number; }
const rateLimitStore = new Map<string, RateLimitRecord>();
function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const rec = rateLimitStore.get(key);
  if (!rec || now > rec.resetAt) { rateLimitStore.set(key, { count: 1, resetAt: now + windowMs }); return true; }
  if (rec.count >= max) return false;
  rec.count++;
  return true;
}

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
  // FIX P1-1: 30 searches per hour per IP
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  if (!checkRateLimit(ip, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Rate limit reached. Please wait before searching again." }, { status: 429 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const query = body.query as string | undefined;

    if (!query?.trim()) {
      return NextResponse.json({ error: "Search query required." }, { status: 400 });
    }

    // ── Step 1: Agent parses intent into a structured plan ────────────────
    const plan = await agentPlanSearch(query);

    // ── Step 2: Smart Firestore Fetching (Crash-Proof) ────────────────────
    let ref = adminDb.collection("venues").where("status", "==", "active");
    if (plan.city)     ref = ref.where("city",     "==", plan.city);
    if (plan.category) ref = ref.where("category", "==", plan.category);

    let snap = await ref.limit(30).get();

    // 🔥 SMART FALLBACK: If the user was too strict and we get 0 results, 
    // we drop the category and just search the city to ensure we return *something*.
    if (snap.empty && plan.city && plan.category) {
      console.warn(`[Agent Search] 0 results for ${plan.category} in ${plan.city}. Running fallback query...`);
      ref = adminDb.collection("venues")
        .where("status", "==", "active")
        .where("city", "==", plan.city);
      snap = await ref.limit(30).get();
      
      plan.category = ""; // Clear the category from the plan since we dropped it
    }

    // Safely cast the Firestore documents to our crash-proof local type
    let venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as AgentVenue));
                                                                       
    // ── Step 3: PROFESSIONAL COMPOSITE RANKING ALGORITHM ──────────────────
    // Instead of just sorting by 'bookingCount', we calculate a composite score.
    // 1 booking = 1 point. 1 star rating = 2 points. 
    // NEW VENUE BOOST: If it has 0 bookings, we artificially give it 5 base points so it isn't buried.
    venues.sort((a, b) => {
      const aBookings = Number(a.bookingCount) || 0;
      const bBookings = Number(b.bookingCount) || 0;
      
      const aRating = Number(a.rating) || 0;
      const bRating = Number(b.rating) || 0;

      const aScore = aBookings === 0 ? 5 : (aBookings * 1) + (aRating * 2);
      const bScore = bBookings === 0 ? 5 : (bBookings * 1) + (bRating * 2);

      return bScore - aScore; // Highest score goes first
    });

    // ── Step 4: Client-side logic & Fuzzy Budget ──────────────────────────
    if (plan.minCapacity > 0) {
      venues = venues.filter(v => (Number(v.maxGuestCapacity || v.capacity || 0)) >= plan.minCapacity);
    }
    
    // 15% Fuzzy Budget gives the AI room to negotiate or upsell slightly pricier, better venues
    if (plan.maxBudget > 0 && plan.maxBudget < 999_999_999) {
      const fuzzyBudget = plan.maxBudget * 1.15;
      venues = venues.filter(v => (Number(v.price) || 0) <= fuzzyBudget);
    }
        // ── Step 5: Strict Mapping to VenueContext (100% Crash-Proof) ─────────
    // We slice the top 15 results to save on Groq AI token costs
    const venueContexts: VenueContext[] = venues.slice(0, 15).map(v => ({
      id:               v.id,
      propertyName:     String(v.propertyName || "Unnamed Venue"),
      category:         String(v.category || "Venue Space"),
      city:             String(v.city || "India"),
      price:            Number(v.price || 0),
      
      minGuestCapacity: Number(v.minGuestCapacity || v.capacity || 1),
      maxGuestCapacity: Number(v.maxGuestCapacity || v.capacity || 100),
      
      amenities:        Array.isArray(v.amenities) ? v.amenities : [],
      description:      String(v.aiDescription || v.description || "A verified venue on Citiviser."),
      rating:           Number(v.rating || 0),
      bookingCount:     Number(v.bookingCount || 0),
      slug:             String(v.slug || v.id),
    }));

    // ── Step 6: Agent ranks and recommends autonomously ───────────────────
    const result = await agentRankVenues(venueContexts, plan);

    return NextResponse.json(result);

  } catch (err) {
    console.error("[Agent Search Error]:", err);
    const message = err instanceof Error ? err.message : "Agent search encountered a critical failure.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
                               }

