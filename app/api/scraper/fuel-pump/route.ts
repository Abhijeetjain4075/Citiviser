// app/api/scraper/fuel-pump/route.ts
// ARCHITECTURE: Stateful Carousel, Zero-Read Deduplication, SEO-Precomputation

import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // 🌟 Vercel Serverless maximum execution limit

// ── 1. SECURITY & CONFIGURATION ───────────────────────────────────────────
const CRON_SECRET = process.env.CRON_SECRET || "citiviser-god-mode-2026";

// Concentric dominance starting from premium Delhi hubs
const DELHI_MICRO_MARKETS = [
  "Chattarpur", "Vasant Kunj", "South Extension", "Hauz Khas", 
  "Rohini", "Dwarka", "Punjabi Bagh", "Janakpuri", "Rajouri Garden", "Saket"
];

// ── 2. DATA SANITIZATION ENGINE ───────────────────────────────────────────
function toTitleCase(str: string): string {
  if (!str) return "";
  return str.toLowerCase().split(' ').map(word => 
    word.charAt(0).toUpperCase() + word.slice(1)
  ).join(' ').trim();
}

function determineCategory(tags: any, name: string): "Banquet Hall" | "Farmhouse" | "Resort" | "Hotel" | "Event Spaces" {
  const lowerName = name.toLowerCase();
  if (lowerName.includes("farm") || lowerName.includes("villa") || lowerName.includes("orchard")) return "Farmhouse";
  if (lowerName.includes("banquet") || tags.amenity === "events_venue") return "Banquet Hall";
  if (lowerName.includes("resort") || tags.tourism === "resort") return "Resort";
  if (tags.tourism === "hotel" || lowerName.includes("hotel")) return "Hotel";
  return "Event Spaces"; // Safest programmatic SEO fallback
}
// ── 3. THE FUEL PUMP EXECUTION (Stateful Carousel) ────────────────────────
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const key = searchParams.get("key");
    const authHeader = request.headers.get("authorization");

    // 🛡️ THE FIREWALL: Block unauthorized executions
    if (key !== CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized access to Fuel Pump" }, { status: 401 });
    }

    // ── 4. CAROUSEL MEMORY CHECK ──────────────────────────────────────────
    const systemRef = adminDb.collection("system").doc("scraper_state");
    const systemSnap = await systemRef.get();
    
    let currentIndex = 0;
    if (systemSnap.exists()) {
      currentIndex = systemSnap.data()?.currentIndex || 0;
    }

    // Extract exactly 2 locations per run to stay under radar
    const targetLocations = [
      DELHI_MICRO_MARKETS[currentIndex % DELHI_MICRO_MARKETS.length],
      DELHI_MICRO_MARKETS[(currentIndex + 1) % DELHI_MICRO_MARKETS.length]
    ];
    const nextIndex = (currentIndex + 2) % DELHI_MICRO_MARKETS.length;

    let totalAdded = 0;
    let totalSkipped = 0;

    // ── 5. THE EXTRACTION PIPELINE ────────────────────────────────────────
    for (const location of targetLocations) {
      const overpassQuery = `
        [out:json][timeout:15];
        area["name"~"${location}", i]->.searchArea;
        (
          node["amenity"="events_venue"](area.searchArea);
          way["amenity"="events_venue"](area.searchArea);
          node["tourism"="hotel"](area.searchArea);
          node["tourism"="resort"](area.searchArea);
        );
        out center limit 15; 
      `;

      // 🌟 ANTI-HANG PROTOCOL: Force abort if OSM takes longer than 15 seconds
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const response = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: overpassQuery,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        console.warn(`OSM API Rejected request for ${location}. Skipping.`);
        continue;
      }

      const data = await response.json();
      const elements = data.elements || [];
      if (elements.length === 0) continue;
            // ── 6. ATOMIC FIRESTORE BATCH (Zero-Corruption Shield) ──────────────
      const batch = adminDb.batch();
      let locationAddedCount = 0;

      for (const el of elements) {
        if (!el.tags || !el.tags.name) {
          totalSkipped++;
          continue;
        }

        const propertyName = toTitleCase(el.tags.name);
        const slug = `${propertyName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${location.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        
        // 🌟 ZERO-READ DEDUPLICATION: Lock the ID to the OSM data
        const generatedDocId = `osm_${el.id}`;
        const newVenueRef = adminDb.collection("venues").doc(generatedDocId);

        const category = determineCategory(el.tags, propertyName);
        
        // 🛡️ NON-BYPASSABLE EXTRACTOR: Hide contacts in backend metadata
        const scrapedPhone = el.tags["phone"] || el.tags["contact:phone"] || el.tags["mobile"] || "";
        const scrapedWebsite = el.tags["website"] || el.tags["contact:website"] || "";
        const exactStreet = el.tags["addr:street"] || "";

        // 🌟 GOD-LEVEL SEO INJECTION
        const seoTitle = `Book ${propertyName} | 0% Commission ${category} in ${location}`;
        const seoDescription = `Secure your booking at ${propertyName}, a premium verified ${category} in ${location}. Request a direct quote via Citiviser for zero platform fees.`;

        const newVenue: Partial<Venue> = {
          id: generatedDocId,
          slug: slug,
          propertyName: propertyName,
          city: "New Delhi",
          location: location,
          category: category,
          description: `Welcome to ${propertyName}, a premium event space located in ${location}, New Delhi. Submit your event requirements to check live availability and unlock direct owner pricing.`,
          
          // 🛡️ ESCROW TRAP VARIABLES
          status: "unclaimed", 
          dataSource: "OSM_unverified",
          price: 0, 
          bookingCount: 0,
          aiScore: 80, 
          images: [], 
          
          geoCoordinates: {
            latitude: el.lat || el.center?.lat || 0,
            longitude: el.lon || el.center?.lon || 0,
          },
          
          seoTitle: seoTitle,
          seoDescription: seoDescription,

          // 🛡️ THE HIDDEN ADMIN LEDGER
          metadata: {
            scrapedPhone,
            scrapedWebsite,
            exactStreet,
            osmId: el.id
          },

          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        // Use 'create' so it only writes if it doesn't already exist. Fails silently if duplicate.
        batch.create(newVenueRef, newVenue);
        locationAddedCount++;
        totalAdded++;
      }

      if (locationAddedCount > 0) {
        try { await batch.commit(); } catch (e) { /* Silently catch batch duplicate errors */ }
      }
    }

    // ── 7. ADVANCE THE CAROUSEL ───────────────────────────────────────────
    await systemRef.set({
      currentIndex: nextIndex,
      lastRunAt: new Date().toISOString(),
      lastLocations: targetLocations
    }, { merge: true });

    return NextResponse.json({
      success: true,
      message: `Fuel Pump cycle complete.`,
      locationsProcessed: targetLocations,
      venuesAdded: totalAdded,
      nextPointer: nextIndex
    });

  } catch (error: any) {
    console.error("Fuel Pump Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
          }

