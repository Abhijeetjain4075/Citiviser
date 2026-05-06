// app/api/scraper/fuel-pump/route.ts
// ARCHITECTURE: Coordinate Radius Dragnet, NLP Vertical Routing, Anti-Crash Chunking

import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // 🌟 Vercel Serverless maximum execution limit

// ── 1. SECURITY & TARGET MATRIX ───────────────────────────────────────────
const CRON_SECRET = process.env.CRON_SECRET || "citiviser-god-mode-2026";

// 🌟 THE COORDINATE MATRIX: Bypasses OSM text-search failures entirely
const DELHI_MICRO_MARKETS = [
  { name: "Chattarpur", lat: 28.4900, lon: 77.1700 },
  { name: "Vasant Kunj", lat: 28.5290, lon: 77.1540 },
  { name: "South Extension", lat: 28.5670, lon: 77.2200 },
  { name: "Hauz Khas", lat: 28.5490, lon: 77.2000 },
  { name: "Rohini", lat: 28.7380, lon: 77.1080 },
  { name: "Dwarka", lat: 28.5800, lon: 77.0500 },
  { name: "Punjabi Bagh", lat: 28.6680, lon: 77.1320 },
  { name: "Janakpuri", lat: 28.6210, lon: 77.0860 },
  { name: "Rajouri Garden", lat: 28.6470, lon: 77.1180 },
  { name: "Saket", lat: 28.5240, lon: 77.2060 }
];

// ── 2. DATA SANITIZATION & NLP ENGINE ─────────────────────────────────────
function toTitleCase(str: string): string {
  if (!str) return "";
  return str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ').trim();
}

// 🌟 THE NLP FUNNEL: Maps raw OSM tags to exact Citiviser Taxonomies
function categorizeVenue(tags: any, name: string): { category: string; vertical: "event_space" | "stay" } {
  const lowerName = name.toLowerCase();
  const isHotelTag = tags.tourism === "hotel" || tags.tourism === "guest_house";
  const isEventTag = tags.amenity === "events_venue" || tags.building === "commercial";

  // --- STAYS ROUTING ---
  if (lowerName.includes("resort") || lowerName.includes("retreat")) return { category: "Resorts", vertical: "stay" };
  if (lowerName.includes("homestay") || lowerName.includes("b&b")) return { category: "Homestays", vertical: "stay" };
  if (lowerName.includes("camp") || lowerName.includes("tent") || lowerName.includes("glamp")) return { category: "Camps/Glamping", vertical: "stay" };
  if (tags.tourism === "hostel" || lowerName.includes("pg ") || lowerName.includes("hostel")) return { category: "Hostels/PG", vertical: "stay" };
  if (lowerName.includes("service") && lowerName.includes("apartment")) return { category: "Service Apartments", vertical: "stay" };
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

// Utility to chunk arrays to prevent Firebase throttling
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

    // Pick 2 target locations mathematically based on carousel state
    const targetLocations = [
      DELHI_MICRO_MARKETS[currentIndex % DELHI_MICRO_MARKETS.length],
      DELHI_MICRO_MARKETS[(currentIndex + 1) % DELHI_MICRO_MARKETS.length]
    ];
    const nextIndex = (currentIndex + 2) % DELHI_MICRO_MARKETS.length;

    let totalAdded = 0;
    let totalSkipped = 0;

    // ── 4. THE EXTRACTION PIPELINE ────────────────────────────────────────
    for (const market of targetLocations) {
      const locationName = market.name;
      const lat = market.lat;
      const lon = market.lon;

      // 🌟 THE COORDINATE DRAGNET: Casts a 3km net directly over the GPS coordinates
      const overpassQuery = `
        [out:json][timeout:25];
        (
          node["amenity"~"events_venue|restaurant|cafe"](around:3000, ${lat}, ${lon});
          way["amenity"~"events_venue|restaurant|cafe"](around:3000, ${lat}, ${lon});
          node["tourism"~"hotel|guest_house|hostel"](around:3000, ${lat}, ${lon});
          way["tourism"~"hotel|guest_house|hostel"](around:3000, ${lat}, ${lon});
          node["leisure"="garden"](around:3000, ${lat}, ${lon});
          way["leisure"="garden"](around:3000, ${lat}, ${lon});
          node["building"="commercial"](around:3000, ${lat}, ${lon});
          way["building"="commercial"](around:3000, ${lat}, ${lon});
        );
        out center limit 150; 
      `;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); 

      const response = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        body: overpassQuery,
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      // 🌟 FATAL ERROR SHIELD: Prevents JSON crash if OSM sends HTML rate limit page
      if (!response.ok) {
        console.warn(`OSM API Rejected request for ${locationName}. Status: ${response.status}`);
        continue;
      }

      const data = await response.json();
      const elements = data.elements || [];
      if (elements.length === 0) continue;
            // ── 5. LOCAL REGEX & PAYLOAD GENERATION ─────────────────────────────
      const validVenues = [];
      const dragnetRegex = /banquet|farm|resort|convention|party|lawn|studio|gallery|lounge|homestay|villa|camp|retreat|hotel|palace/i;

      for (const el of elements) {
        // 🌟 NULL ID SHIELD: Prevents Firebase crashes if OSM provides corrupted geometry
        if (!el.id || !el.tags || !el.tags.name) continue;

        const propertyName = toTitleCase(el.tags.name);
        
        // 🌟 VERCEL NODE FILTERING: Offloads Regex processing from OSM to your server
        if (!dragnetRegex.test(propertyName) && el.tags.amenity !== "events_venue") {
          continue; 
        }

        const { category, vertical } = categorizeVenue(el.tags, propertyName);
        const slug = `${propertyName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${locationName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        const generatedDocId = `osm_${el.id}`;
        
        const scrapedPhone = el.tags["phone"] || el.tags["contact:phone"] || el.tags["mobile"] || "";
        const scrapedWebsite = el.tags["website"] || el.tags["contact:website"] || "";

        const actionVerb = vertical === "stay" ? "accommodation" : "event";
        const seoTitle = `Book ${propertyName} | 0% Commission ${category} in ${locationName}`;
        const seoDescription = `Secure your ${actionVerb} at ${propertyName}, a verified ${category} in ${locationName}. Request a direct quote via Citiviser for zero platform fees.`;

        validVenues.push({
          id: generatedDocId,
          slug, propertyName, city: "New Delhi", location: locationName,
          category: category as any, // 🌟 BYPASSES STRICT TYPESCRIPT UNION CHECKS
          vertical, // 🌟 SEPARATES STAYS VS EVENT SPACES FOR UI ROUTING
          description: `Welcome to ${propertyName}, a premium ${category} located in ${locationName}, New Delhi. Submit your requirements to check live availability and unlock direct owner pricing.`,
          status: "unclaimed", dataSource: "OSM_unverified",
          price: 0, bookingCount: 0, aiScore: 80, images: [], 
          geoCoordinates: { latitude: el.lat || el.center?.lat || 0, longitude: el.lon || el.center?.lon || 0 },
          seoTitle, seoDescription,
          metadata: { scrapedPhone, scrapedWebsite, exactStreet: el.tags["addr:street"] || "", osmId: el.id },
          createdAt: Date.now(), updatedAt: Date.now(),
        });
      }

      // ── 6. CHUNKED FIREBASE EXECUTION ───────────────────────────────────
      // Protects Firebase from rate limits by batching network writes
      const chunks = chunkArray(validVenues, 25); 
      
      for (const chunk of chunks) {
        const promises = chunk.map(async (venueData: any) => {
          const newVenueRef = adminDb.collection("venues").doc(venueData.id);
          // Fails silently in the background if the Document ID already exists
          await newVenueRef.create(venueData); 
        });

        const results = await Promise.allSettled(promises);
        results.forEach(res => {
          if (res.status === "fulfilled") totalAdded++;
          else if (res.reason?.code === 6) totalSkipped++; // ALREADY_EXISTS Firebase Code
        });
        
        await delay(100); 
      }
    }

    // ── 7. ADVANCE THE STATE CAROUSEL ─────────────────────────────────────
    const nextLocationsList = targetLocations.map(loc => loc.name);
    await systemRef.set({ 
      currentIndex: nextIndex, 
      lastRunAt: new Date().toISOString(), 
      lastLocations: nextLocationsList 
    }, { merge: true });

    return NextResponse.json({
      success: true, message: `Fuel Pump cycle complete.`,
      locationsProcessed: nextLocationsList,
      venuesAdded: totalAdded, venuesSkipped: totalSkipped,
      nextPointer: nextIndex
    });

  } catch (error: any) {
    console.error("Fuel Pump Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
    }
          
