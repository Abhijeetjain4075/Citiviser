// app/api/scraper/fuel-pump/route.ts
// ARCHITECTURE: Fully Parallel AI Matrix, Perfect Payload Encoding, Serverless Optimized

import { NextResponse } from "next/server";
import axios from "axios";
import * as cheerio from "cheerio";
import { verifyAndEnrichScrapedVenue } from "@/lib/groq";
import { safeScrapeUrl } from "@/lib/safeUrl";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60; // 🌟 Vercel Strict Serverless Limit


// In-memory scraper state (was Firestore). Lost on cold start, but
// the cron re-runs every hour, and re-scanning the same market is
// harmless (the venue upsert is idempotent).
const scraperState = { currentIndex: 0 };

// Upsert helper for scraped venues. Maps the scraper's flat shape
// into the Postgres schema and ON CONFLICT DO NOTHING.
import { getDb } from "@/db/client";
import { venues } from "@/db/schema";
import { sql } from "drizzle-orm";

async function upsertScrapedVenue(venueData: any): Promise<void> {
  const db = getDb();
  await db.insert(venues).values({
    id:             venueData.id,
    slug:           venueData.slug ?? venueData.id,
    propertyName:   venueData.propertyName ?? venueData.name ?? "Unnamed",
    propertyType:   (["Banquet Hall","Farmhouse","Resort","Conference Room","Marriage Garden","Homestay","Rooftop","Lawn","Hotel","Other"] as const).includes(venueData.propertyType)
                    ? venueData.propertyType : "Other",
    address:        venueData.address ?? null,
    city:           venueData.city ?? null,
    state:          venueData.state ?? null,
    country:        venueData.country ?? "India",
    lat:            venueData.lat ?? null,
    lng:            venueData.lng ?? null,
    price:          String(venueData.price ?? 0),
    description:    venueData.description ?? null,
    coverImage:     venueData.coverImage ?? null,
    images:         Array.isArray(venueData.images) ? venueData.images : [],
    amenities:      Array.isArray(venueData.amenities) ? venueData.amenities : [],
    status:         "unclaimed",
    verified:       false,
    featured:       false,
    listingType:    "Venue",
  } as any).onConflictDoNothing();
}

// ── 1. STRICT SECURITY & TARGET MATRIX ────────────────────────────────────
const CRON_SECRET = process.env.CRON_SECRET;

if (!CRON_SECRET) {
  console.error("FATAL: CRON_SECRET environment variable is missing.");
}

const DELHI_MICRO_MARKETS = [
  { name: "Ghitorni", lat: 28.4921, lon: 77.1207 },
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
// ── 2. SCORING ENGINE & TAXONOMY (Local Vercel Node Processing) ───────────
function toTitleCase(str: string): string {
  if (!str) return "";
  return str.toLowerCase().split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ').trim();
}

function calculateConfidenceScore(name: string, tags: any): number {
  const lowerName = name.toLowerCase();
  
  // THE GUILLOTINE: Hard Kill to save compute and protect the DB
  const junkRegex = /dhaba|mcdonald|kfc|burger|pizza|subway|domino|atm|clinic|hospital|school|college|kirana|store|shop|bakery|gym|salon/i;
  if (junkRegex.test(name)) return 0; 

  let score = 0;
  if (tags.amenity === "events_venue" || tags.tourism === "hotel" || tags.tourism === "resort") score += 50;
  if (tags.tourism === "guest_house" || tags.tourism === "hostel") score += 30;
  if (tags.amenity === "restaurant" || tags.amenity === "cafe" || tags.leisure === "garden" || tags.building === "commercial") score += 10;

  const premiumRegex = /banquet|resort|palace|grand|mahal|court|estate|club|villa|retreat|farm|orchard|lounge/i;
  if (premiumRegex.test(name)) score += 40;

  if (lowerName.startsWith("the ") || lowerName.includes("royal") || lowerName.includes("imperial") || lowerName.includes("sapphire") || lowerName.includes("premium")) score += 30;

  return score;
}

function categorizeVenue(tags: any, name: string): { category: string; vertical: "event_space" | "stay" } {
  const lowerName = name.toLowerCase();
  const isHotelTag = tags.tourism === "hotel" || tags.tourism === "guest_house";
  const isEventTag = tags.amenity === "events_venue" || tags.building === "commercial";

  if (lowerName.includes("resort") || lowerName.includes("retreat")) return { category: "Resorts", vertical: "stay" };
  if (lowerName.includes("homestay") || lowerName.includes("b&b")) return { category: "Homestays", vertical: "stay" };
  if (lowerName.includes("camp") || lowerName.includes("tent") || lowerName.includes("glamp")) return { category: "Camps/Glamping", vertical: "stay" };
  if (tags.tourism === "hostel" || lowerName.includes("pg ") || lowerName.includes("hostel")) return { category: "Hostels/PG", vertical: "stay" };
  if (lowerName.includes("service") && lowerName.includes("apartment")) return { category: "Service Apartments", vertical: "stay" };
  if (lowerName.includes("farm") && isHotelTag) return { category: "Farm Stays", vertical: "stay" };
  if (lowerName.includes("villa") && isHotelTag) return { category: "Villas", vertical: "stay" };
  if (isHotelTag && !isEventTag && !lowerName.includes("banquet")) return { category: "Hotels", vertical: "stay" };

  if (lowerName.includes("meeting") || lowerName.includes("conference") || lowerName.includes("convention")) return { category: "Conference & Meeting Rooms", vertical: "event_space" };
  if (lowerName.includes("lawn") || lowerName.includes("garden") || lowerName.includes("meadow") || lowerName.includes("orchard")) return { category: "Lawns & Open Gardens", vertical: "event_space" };
  if (lowerName.includes("studio") || lowerName.includes("gallery") || lowerName.includes("rooftop") || lowerName.includes("lounge")) return { category: "Unique / Experience Spaces", vertical: "event_space" };
  if (lowerName.includes("hotel") && isEventTag) return { category: "Hotel Event Spaces", vertical: "event_space" };
  if ((lowerName.includes("farm") || lowerName.includes("villa") || lowerName.includes("estate")) && !isHotelTag) return { category: "Farmhouses & Villas", vertical: "event_space" };
  if ((tags.amenity === "restaurant" || tags.amenity === "cafe") && (lowerName.includes("party") || lowerName.includes("banquet") || lowerName.includes("club"))) return { category: "Restaurants & Cafes (Event Booking)", vertical: "event_space" };
  if (lowerName.includes("banquet") || lowerName.includes("palace") || lowerName.includes("grand") || lowerName.includes("mahal") || lowerName.includes("court")) return { category: "Banquet Halls", vertical: "event_space" };

  return { category: "Party Halls / Celebration Spaces", vertical: "event_space" };
}

// ── 3. ASYNC CONTACT HUNTER (Serverless Optimized) ────────────────────────
async function fastContactScraper(url: string | null): Promise<{ email: string; phone: string }> {
  if (!url) return { email: "", phone: "" };

  // SSRF GUARD: OSM-supplied website tags are semi-trusted — validate before
  // any outbound request (blocks metadata/localhost/private ranges).
  const safe = safeScrapeUrl(url);
  if (!safe.ok || !safe.url) return { email: "", phone: "" };
  
  try {
    const { data } = await axios.get(safe.url, {
      timeout: 3500, // Hard kill external fetches to protect Vercel limits
      maxContentLength: 512 * 1024,
      maxBodyLength: 512 * 1024,
      maxRedirects: 0,
      headers: { "User-Agent": "Mozilla/5.0 CitiviserDataEngine/8.2", "Accept": "text/html" }
    });

    const $ = cheerio.load(data);
    const bodyText = $('body').text();
    let email = "", phone = "";

    $('a[href^="mailto:"]').each((_, el) => { if (!email) email = $(el).attr('href')?.replace('mailto:', '').split('?')[0].trim() || ""; });
    $('a[href^="tel:"]').each((_, el) => { if (!phone) phone = $(el).attr('href')?.replace('tel:', '').trim() || ""; });
    
    if (!phone) {
      $('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"]').each((_, el) => {
        const waMatch = $(el).attr('href')?.match(/\d{10,12}/);
        if (waMatch) phone = waMatch[0];
      });
    }

    if (!phone) {
      const indianPhoneMatch = bodyText.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
      if (indianPhoneMatch) phone = indianPhoneMatch[0].trim();
    }

    return { email, phone };
  } catch (err: unknown) {
    return { email: "", phone: "" }; 
  }
                         }
  // ── 4. THE MASTER FUEL PUMP EXECUTION ─────────────────────────────────────
export async function GET(request: Request) {
  try {
    if (!CRON_SECRET) return NextResponse.json({ error: "Secret missing." }, { status: 500 });

    // FIX P2-6: Removed query-param (?key=SECRET) auth — URL params are logged
    // in Vercel logs, browser history, and server access logs, leaking the secret.
    // Bearer-header-only auth is consistent with runPipeline and auto-blog routes.
    if (request.headers.get("authorization") !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // The scraper state was a Firestore singleton. Now kept in-memory
    // (the cron re-runs every hour, and the current index is
    // non-critical state — at worst we re-scan the same market).
    const currentIndex = scraperState.currentIndex;
    const market = DELHI_MICRO_MARKETS[currentIndex % DELHI_MICRO_MARKETS.length];
    const nextIndex = (currentIndex + 1) % DELHI_MICRO_MARKETS.length;

    let totalAdded = 0; let totalSkipped = 0;

    const overpassQuery = `
      [out:json][timeout:10];
      (
        node["amenity"~"events_venue|restaurant|cafe"](around:3000, ${market.lat}, ${market.lon});
        way["amenity"~"events_venue|restaurant|cafe"](around:3000, ${market.lat}, ${market.lon});
        node["tourism"~"hotel|guest_house|hostel"](around:3000, ${market.lat}, ${market.lon});
        way["tourism"~"hotel|guest_house|hostel"](around:3000, ${market.lat}, ${market.lon});
        node["leisure"="garden"](around:3000, ${market.lat}, ${market.lon});
        way["leisure"="garden"](around:3000, ${market.lat}, ${market.lon});
        node["building"="commercial"](around:3000, ${market.lat}, ${market.lon});
        way["building"="commercial"](around:3000, ${market.lat}, ${market.lon});
      );
      out center 3000; 
    `;

    const cleanQuery = overpassQuery.replace(/\s+/g, ' ').trim();
    const encodedPayload = new URLSearchParams({ data: cleanQuery }).toString();

    const OSM_ENDPOINTS = [
      "https://overpass-api.de/api/interpreter",
      "https://lz4.overpass-api.de/api/interpreter",
      "https://z.overpass-api.de/api/interpreter"
    ];

    let elements: any[] = [];
    let successfulFetch = false;

    for (const endpoint of OSM_ENDPOINTS) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000); 
        
        console.log(`[Fuel Pump] Attempting OSM extraction via: ${endpoint}`);
        
        const response = await fetch(endpoint, {
          method: "POST", 
          body: encodedPayload, 
          headers: { 
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "CitiviserDataEngine/8.2 (contact@citiviser.com)"
          }, 
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);

        if (response.ok) {
          const data = await response.json();
          elements = data.elements || [];
          if (elements.length > 0) {
            console.log(`[Fuel Pump] Success! Extracted ${elements.length} nodes from ${endpoint}`);
            successfulFetch = true;
            break; 
          } else {
             console.warn(`[Fuel Pump] ${endpoint} returned 0 elements.`);
          }
        } else {
          console.warn(`[Fuel Pump] ${endpoint} blocked request. Status: ${response.status} ${response.statusText}`);
        }
      } catch (err: unknown) {
        console.warn(`[Fuel Pump] ${endpoint} timed out or failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (!successfulFetch || elements.length === 0) {
      return NextResponse.json({ error: "All OSM Endpoints Failed or Blocked" }, { status: 502 });
    }
        // 🌟 PHASE 2: LOCAL SCORING & THE "TOP-10" SLICER
    const scoredVenues = [];
    for (const el of elements) {
      if (!el.id || !el.tags || !el.tags.name) continue;
      const propertyName = toTitleCase(el.tags.name);
      const score = calculateConfidenceScore(propertyName, el.tags);
      if (score >= 30) {
        scoredVenues.push({ el, propertyName, score });
      }
    }

    const topVenues = scoredVenues.sort((a, b) => b.score - a.score).slice(0, 10);
    
    // 🌟 PHASE 3: FULLY PARALLEL AI PROCESSING (The 60s Timeout Fix)
    // Runs all 10 venues concurrently. Total execution time drops from ~40s to ~5s.
    const payloadPromises = topVenues.map(async (venue) => {
      try {
        const { el, propertyName, score } = venue;
        const generatedDocId = `osm_${el.id}`;
        const { category, vertical } = categorizeVenue(el.tags, propertyName);
        
        const osmWebsite = el.tags["website"] || el.tags["contact:website"] || null;
        let phone = el.tags["phone"] || el.tags["contact:phone"] || el.tags["mobile"] || "";
        let email = el.tags["email"] || el.tags["contact:email"] || "";

        // Inner-Parallel execution of Axios and Groq
        const [scrapedContact, aiResult] = await Promise.all([
          (!phone && osmWebsite) ? fastContactScraper(osmWebsite) : Promise.resolve({ phone: "", email: "" }),
          verifyAndEnrichScrapedVenue({
            rawName: propertyName, tags: el.tags, location: market.name, city: "New Delhi", category
          })
        ]);

        if (scrapedContact.phone) phone = scrapedContact.phone;
        if (scrapedContact.email) email = scrapedContact.email;

        const finalName = aiResult.approved ? aiResult.refinedName : propertyName;
        const slug = `${finalName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${market.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

        const lat = el.lat || el.center?.lat || market.lat;
        const lon = el.lon || el.center?.lon || market.lon;

        // Ensure payload strictly matches the TypeScript schema
        return {
          id: generatedDocId,
          slug, propertyName: finalName, city: "New Delhi", location: market.name,
          category: category as any, vertical, 
          description: aiResult.aiDescription || "",
          
          // 🌟 THE AI POTENTIAL MATRIX
          spatialVibe: aiResult.spatialVibe || "",
          capacityTier: aiResult.capacityTier || "",
          idealFor: aiResult.idealFor || [],
          
          status: "unclaimed", dataSource: "OSM_AI_Enriched",
          price: 0, priceUnit: "day", bookingCount: 0, aiScore: score, images: [], 
          geoCoordinates: { latitude: lat, longitude: lon },
          seoTitle: aiResult.seoTitle || "", seoDescription: aiResult.seoDescription || "",
          metadata: { scrapedPhone: phone, scrapedEmail: email, scrapedWebsite: osmWebsite || "", osmId: el.id, inferredCapacity: aiResult.inferredCapacity || 0 },
          createdAt: Date.now(), updatedAt: Date.now(),
        };
      } catch (err: unknown) {
        // Silent catch prevents a single bad venue from crashing the entire batch
        console.warn(`[Fuel Pump] Skipping venue ${venue.propertyName} due to processing error.`);
        return null; 
      }
    });

    // Wait for all 10 parallel processes to finish, then filter out any that failed
    const resolvedPayloads = await Promise.all(payloadPromises);
    const enhancedPayloads = resolvedPayloads.filter((p) => p !== null);

    // 🌟 PHASE 4: FIREBASE CHUNKED INGESTION
    // Batched into chunks of 5 to protect Firebase write limits
    const chunks = Array.from({ length: Math.ceil(enhancedPayloads.length / 5) }, (v, i) => enhancedPayloads.slice(i * 5, i * 5 + 5));
    
    for (const chunk of chunks) {
      const promises = chunk.map(async (venueData: any) => {
        // Use the Drizzle venue upsert. The .onConflictDoNothing() pattern
        // means re-scraping the same market is idempotent (the existing
        // venue row is left as-is, no error).
        await upsertScrapedVenue(venueData);
      });
      const results = await Promise.allSettled(promises);
      results.forEach((res, i) => {
        if (res.status === "fulfilled") {
          totalAdded++;
        } else {
          const msg = (res.reason as any)?.message ?? String(res.reason);
          if (/duplicate key|already exists/i.test(msg)) totalSkipped++;
          else console.warn(`[Fuel Pump] Write error for chunk[${i}]:`, msg);
        }
      });
    }

    // Advance state carousel
    scraperState.currentIndex = nextIndex;

    return NextResponse.json({
      success: true, message: `Fuel Pump 8.2 Sequence Complete.`,
      locationsProcessed: [market.name], venuesAdded: totalAdded, venuesSkipped: totalSkipped, nextPointer: nextIndex
    });

  } catch (error: any) {
    console.error("Fuel Pump Error:", error);
    return NextResponse.json({ success: false, error: "Scraper failed. Please try again later." }, { status: 500 });
  }
                                                             }

