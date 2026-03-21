// app/api/agent-search/route.ts — Agentic venue search
// ─────────────────────────────────────────────────────────────────────────────
// Upgraded Features:
//   ✅ Crash-Proof DB Query: Removed Firestore .orderBy to prevent Missing Index errors.
//   ✅ Smart Fallback Logic: Drops the category filter if the initial search is too strict.
//   ✅ 15% Fuzzy Budget: Finds slightly pricier venues to give the Negotiation tool options.
//   ✅ Strict Type Mapping: Zero chance of `undefined` variables crashing the AI.
// ─────────────────────────────────────────────────────────────────────────────

import { NextRequest, NextResponse }        from "next/server";
import { adminDb }                          from "@/lib/firebaseAdmin";
import { agentPlanSearch, agentRankVenues } from "@/lib/groq";
import type { VenueContext }                from "@/lib/groq";
import type { Venue }                       from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req: NextRequest) {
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

    // 🔥 SMART FALLBACK: If the user was too strict (e.g. "Farmhouse in Mumbai") 
    // and we get 0 results, we drop the category and just search Mumbai.
    if (snap.empty && plan.city && plan.category) {
      console.warn(`[Agent Search] 0 results for ${plan.category} in ${plan.city}. Running fallback query...`);
      ref = adminDb.collection("venues")
        .where("status", "==", "active")
        .where("city", "==", plan.city);
      snap = await ref.limit(30).get();
      
      plan.category = ""; 
    }

    let venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));

    // Sort in memory to avoid Firebase Index limits
    venues.sort((a, b) => (Number(b.bookingCount) || 0) - (Number(a.bookingCount) || 0));

    // ── Step 3: Client-side logic & Fuzzy Budget ──────────────────────────
    if (plan.minCapacity > 0) {
      // 🛠️ FIX: Use maxGuestCapacity (with legacy fallback) to ensure the venue fits the user's minimum needs.
      venues = venues.filter(v => (Number(v.maxGuestCapacity || v.capacity || 0)) >= plan.minCapacity);
    }
    
    if (plan.maxBudget > 0 && plan.maxBudget < 999_999_999) {
      const fuzzyBudget = plan.maxBudget * 1.15;
      venues = venues.filter(v => (Number(v.price) || 0) <= fuzzyBudget);
    }

    // ── Step 4: Strict Mapping to VenueContext (100% Crash-Proof) ─────────
    const venueContexts: VenueContext[] = venues.slice(0, 15).map(v => ({
      id:               v.id,
      propertyName:     String(v.propertyName || "Unnamed Venue"),
      category:         String(v.category || "Venue Space"),
      city:             String(v.city || "India"),
      price:            Number(v.price || 0),
      
      // 🛠️ FIX: Perfectly maps to the new God-Level VenueContext in groq.ts
      minGuestCapacity: Number(v.minGuestCapacity || v.capacity || 1),
      maxGuestCapacity: Number(v.maxGuestCapacity || v.capacity || 100),
      
      amenities:        Array.isArray(v.amenities) ? v.amenities : [],
      description:      String(v.aiDescription || v.description || "A verified venue on Citiviser."),
      rating:           Number(v.rating || 0),
      bookingCount:     Number(v.bookingCount || 0),
      slug:             String(v.slug || v.id),
    }));

    // ── Step 5: Agent ranks and recommends autonomously ───────────────────
    const result = await agentRankVenues(venueContexts, plan);

    return NextResponse.json(result);

  } catch (err) {
    console.error("[Agent Search Error]:", err);
    const message = err instanceof Error ? err.message : "Agent search encountered a critical failure.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

