// app/api/scraper/fuel-pump/route.ts
// ARCHITECTURE: Radius Dragnet, NLP Vertical Routing, Anti-Crash Chunking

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

// ── 2. DATA SANITIZATION & NLP ENGINE ─────────────────────────────────────
function toTitleCase(str: string): string {
  if (!str) return "";
  return str.toLowerCase().split(' ').map(word => 
    word.charAt(0).toUpperCase() + word.slice(1)
  ).join(' ').trim();
}

// 🌟 THE NLP FUNNEL: Contextually maps venues to exact Citiviser Taxonomy
function categorizeVenue(tags: any, name: string): { category: string; vertical: "event_space" | "stay" } {
  const lowerName = name.toLowerCase();
  const isHotelTag = tags.tourism === "hotel" || tags.tourism === "guest_house";
  const isEventTag = tags.amenity === "events_venue" || tags.building === "commercial";

  // --- STAYS ROUTING ---
  if (lowerName.includes("resort") || lowerName.includes("retreat")) return { category: "Resorts", vertical: "stay" };
  if (lowerName.includes("homestay") || lowerName.includes("b&b")) return { category: "Homestays", vertical: "stay" };
  if (lowerName.includes("camp") || lowerName.includes("tent") || lowerName.includes("glamp")) return { category: "Camps/Glamping", vertical: "stay" };
  if (tags.tourism === "hostel" || lowerName.includes("pg ") || lowerName.includes("hostel")) return { category: "Hostels/PG", vertical: "stay" };
  if (lowerName.includes("farm") && isHotelTag) return { category: "Farm Stays", vertical: "stay" };
  if (lowerName.includes("villa") && isHotelTag) return { category: "Villas", vertical: "stay" };
  if (isHotelTag && !isEventTag && !lowerName.includes("banquet")) return { category: "Hotels", vertical: "stay" };

  // --- EVENT SPACES ROUTING ---
  if (lowerName.includes("meeting") || lowerName.includes("conference") || lowerName.includes("convention")) return { category: "Conference & Meeting Rooms", vertical: "event_space" };
  if (lowerName.includes("lawn") || lowerName.includes("garden") || lowerName.includes("meadow") || lowerName.includes("orchard")) return { category: "Lawns & Open Gardens", vertical: "event_space" };
  if (lowerName.includes("studio") || lowerName.includes("gallery") || lowerName.includes("rooftop") || lowerName.includes("lounge")) return { category: "Unique / Experience Spaces", vertical: "event_space" };
  if (lowerName.includes("hotel") && isEventTag) return { category: "Hotel Event Spaces", vertical: "event_space" };
  if ((lowerName.includes("farm") || lowerName.includes("villa")) && !isHotelTag) return { category: "Farmhouses & Villas", vertical: "event_space" };
  if ((tags.amenity === "restaurant" || tags.amenity === "cafe") && (lowerName.includes("party") || lowerName.includes("banquet"))) return { category: "Restaurants & Cafes (Event Booking)", vertical: "event_space" };
  if (lowerName.includes("banquet") || lowerName.includes("palace") || lowerName.includes("grand")) return { category: "Banquet Halls", vertical: "event_space" };

  // FALLBACK
  return { category: "Party Halls / Celebration Spaces", vertical: "event_space" };
}

// 🌟 THE CHUNKER: Protects Firebase from parallel connection crashes
const chunkArray = <T>(arr: T[], size: number): T[][] => 
  Array.from({ length: Math.ceil(arr.length / size) }, (v, i) => arr.slice(i * size, i * size + size));

const delay = (ms: number) => new Promise(res => setTimeout(res, ms));
// ── 3. THE FUEL PUMP EXECUTION ────────────────────────────────────────────
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.get("key") !== CRON_SECRET && request.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized access to Fuel Pump" }, { status: 401 });
    }

    const systemRef = adminDb.collection("system").doc("scraper_state");
    const systemSnap = await systemRef.get();
    const currentIndex = systemSnap.exists ? (systemSnap.data()?.currentIndex || 0) : 0;

    const targetLocations = [
      DELHI_MICRO_MARKETS[currentIndex % DELHI_MICRO_MARKETS.length],
      DELHI_MICRO_MARKETS[(currentIndex + 1) % DELHI_MICRO_MARKETS.length]
    ];
    const nextIndex = (currentIndex + 2) % DELHI_MICRO_MARKETS.length;

    let totalAdded = 0;
    let totalSkipped = 0;

    // ── 4. THE EXTRACTION PIPELINE ────────────────────────────────────────
    for (const location of targetLocations) {
      // 🌟 THE RADIUS DRAGNET: Finds the exact target pin, then casts a 3km net
      const overpassQuery = `
        [out:json][timeout:25];
        area["name"~"Delhi", i]->.city;
        nwr["name"~"${location}", i](area.city)->.target;
        (
          node["amenity"~"events_venue|restaurant|cafe"](around.target:3000);
          way["amenity"~"events_venue|restaurant|cafe"](around.target:3000);
          node["tourism"~"hotel|guest_house|hostel"](around.target:3000);
          way["tourism"~"hotel|guest_house|hostel"](around.target:3000);
          node["leisure"="garden"](around.target:3000);
          way["leisure"="garden"](around.target:3000);
          node["building"="commercial"](around.target:3000);
          way["building"="commercial"](around.target:3000);
        );
        out center limit 150; 
      `;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout limit

      const response = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: overpassQuery,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) continue;

      const data = await response.json();
      const elements = data.elements || [];
      if (elements.length === 0) continue;
            // ── 5. LOCAL REGEX & PAYLOAD GENERATION ─────────────────────────────
      const validVenues = [];
      const dragnetRegex = /banquet|farm|resort|convention|party|lawn|studio|gallery|lounge|homestay|villa|camp|retreat|hotel|palace/i;

      for (const el of elements) {
        if (!el.tags || !el.tags.name) continue;

        const propertyName = toTitleCase(el.tags.name);
        
        // 🌟 LOCAL REGEX FILTER: Offloads heavy logic to Vercel Node Engine
        if (!dragnetRegex.test(propertyName) && el.tags.amenity !== "events_venue") {
          continue; 
        }

        const { category, vertical } = categorizeVenue(el.tags, propertyName);
        const slug = `${propertyName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${location.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        const generatedDocId = `osm_${el.id}`;
        
        const scrapedPhone = el.tags["phone"] || el.tags["contact:phone"] || el.tags["mobile"] || "";
        const scrapedWebsite = el.tags["website"] || el.tags["contact:website"] || "";

        // Dynamic SEO based on Vertical (Stay vs Event Space)
        const actionVerb = vertical === "stay" ? "accommodation" : "event";
        const seoTitle = `Book ${propertyName} | 0% Commission ${category} in ${location}`;
        const seoDescription = `Secure your ${actionVerb} at ${propertyName}, a verified ${category} in ${location}. Request a direct quote via Citiviser for zero platform fees.`;

        validVenues.push({
          id: generatedDocId,
          slug, propertyName, city: "New Delhi", location,
          category: category as any, // 🌟 Bypasses strict TypeScript union checks
          vertical, // 🌟 THE CRITICAL ROUTING FLAG
          description: `Welcome to ${propertyName}, a premium ${category} located in ${location}, New Delhi. Submit your requirements to check live availability and unlock direct owner pricing.`,
          status: "unclaimed", dataSource: "OSM_unverified",
          price: 0, bookingCount: 0, aiScore: 80, images: [], 
          geoCoordinates: { latitude: el.lat || el.center?.lat || 0, longitude: el.lon || el.center?.lon || 0 },
          seoTitle, seoDescription,
          metadata: { scrapedPhone, scrapedWebsite, exactStreet: el.tags["addr:street"] || "", osmId: el.id },
          createdAt: Date.now(), updatedAt: Date.now(),
        });
      }

      // ── 6. CHUNKED FIREBASE EXECUTION ───────────────────────────────────
      const chunks = chunkArray(validVenues, 25); // Process 25 parallel writes at a time
      
      for (const chunk of chunks) {
        const promises = chunk.map(async (venueData: any) => {
          const newVenueRef = adminDb.collection("venues").doc(venueData.id);
          await newVenueRef.create(venueData); // Safe background rejection for duplicates
        });

        const results = await Promise.allSettled(promises);
        results.forEach(res => {
          if (res.status === "fulfilled") totalAdded++;
          else if (res.reason?.code === 6) totalSkipped++; // ALREADY_EXISTS silent catch
        });
        
        await delay(100); // 100ms biological pause between chunks
      }
    }

    // ── 7. ADVANCE THE STATE CAROUSEL ─────────────────────────────────────
    await systemRef.set({ currentIndex: nextIndex, lastRunAt: new Date().toISOString(), lastLocations: targetLocations }, { merge: true });

    return NextResponse.json({
      success: true, message: `Fuel Pump cycle complete.`,
      locationsProcessed: targetLocations,
      venuesAdded: totalAdded, venuesSkipped: totalSkipped,
      nextPointer: nextIndex
    });

  } catch (error: any) {
    console.error("Fuel Pump Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
