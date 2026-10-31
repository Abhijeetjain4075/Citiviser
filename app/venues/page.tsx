// app/venues/page.tsx — Programmatic SEO Venue Directory
// ARCHITECTURE: Synchronized SchemaBuilder, Unclaimed SEO Bypass, Strict Corporate E-E-A-T

import type { Metadata, Viewport } from "next";
import { getBaseUrl } from "@/lib/site";
import { headers } from "next/headers";
import { listVenues } from "@/db/repo/venues";
import { toPublicVenueCard } from "@/lib/publicVenue";
import type { PublicVenueCard } from "@/lib/publicVenue";
import VenuesClient from "./VenuesClient";
import SchemaBuilder from "@/components/SchemaBuilder";
import { generateRankMetadata, compressPayload, TARGET_CITIES } from "@/lib/rankEngine";
import { INDIAN_CITIES } from "@/lib/utils";
import citiesJson from "@/public/cities.json";

// Header cities (x-vercel-ip-city) are untrusted + often outside inventory
// (a Pune visitor saw an empty grid titled Pune). Only known Indian cities
// become the display city; everything else falls back to Delhi NCR.
const KNOWN_CITY_NAMES = new Set<string>(
  [
    ...(citiesJson as { name: string }[]).map((c) => c.name.toLowerCase()),
    ...TARGET_CITIES.map((c) => c.toLowerCase()),
    ...INDIAN_CITIES.map((c) => c.toLowerCase()),
    "delhi ncr",
  ]
);

function resolveDisplayCity(raw: unknown): string {
  const name = String(raw ?? "").trim();
  if (/dalles/i.test(name)) return "Delhi NCR";
  if (name && KNOWN_CITY_NAMES.has(name.toLowerCase())) return name;
  return "Delhi NCR";
}

// ── 1. NEXT.JS INFRASTRUCTURE ─────────────────────────────────────────────
export const dynamic = "force-dynamic"; // Ensures fresh programmatic SEO execution

export const viewport: Viewport = {
  themeColor:   "#0A4D92",
  width:        "device-width",
  initialScale: 1,
};

const BASE_URL = getBaseUrl();

// ── 2. DYNAMIC METADATA ENGINE (RankEngine Integration) ───────────────────
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string }>;
}): Promise<Metadata> {
  const [headersList, params] = await Promise.all([headers(), searchParams]);
  const rawCity = params.city || headersList.get("x-vercel-ip-city") || "Delhi NCR";
  const userCity = params.city || resolveDisplayCity(rawCity);
  const category = params.category || "Event venues and stays";
  const canonicalParams = new URLSearchParams();
  if (params.city) canonicalParams.set("city", params.city);
  if (params.category) canonicalParams.set("category", params.category);
  const canonicalPath = `/venues${canonicalParams.size ? `?${canonicalParams.toString()}` : ""}`;

  // Using rankEngine to build flawless E-E-A-T metadata
  return generateRankMetadata({
    title:       `${category} in ${userCity} | Citiviser`,
    description: `Browse ${category.toLowerCase()} in ${userCity}. Direct with owners. Zero guest commission. Not marked verified until we have actually checked the listing.`,
    urlPath:     canonicalPath,
    canonicalUrl: `${BASE_URL}${canonicalPath}`,
    type:        "website",
    keywords:    [
      `${category.toLowerCase()} in ${userCity}`,
      `book venue ${userCity}`,
      "Citiviser venues",
      "zero commission booking",
      "event venues Delhi NCR", "event venues India", "stays in India",
      "direct owner booking"
    ],
  });
}
// ── 3. DATA ACQUISITION PIPELINE (The Fuel Pump Catcher) ──────────────────
async function getInitialVenues(): Promise<{ venues: PublicVenueCard[]; unavailable: boolean }> {
  try {
    // Public directory: published host listings only. Unclaimed/scraped rows
    // are not real inventory and must not appear as bookable venues.
    const active = await listVenues({ status: "published" as const, limit: 100 });
    // Never serialize raw Drizzle venue rows into a public React Server Component
    // payload. Full rows contain owner email/phone, UPI handle, owner UID,
    // moderation flags and SEO internals. Keep this public DTO allowlisted.
    const rawVenues = active.map(toPublicVenueCard);
    return { venues: (compressPayload(rawVenues) as PublicVenueCard[]) || [], unavailable: false };
  } catch (error) {
    console.error("Venues page fetch error:", error);
    // A failed query is not a successfully empty catalogue.
    return { venues: [], unavailable: true };
  }
}
// ── 4. DOM EXECUTION & UI RENDERING ───────────────────────────────────────
export default async function VenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string; q?: string }>;
}) {
  const [headersList, params, venueResult] = await Promise.all([
    headers(),
    searchParams,
    getInitialVenues(),
  ]);
  const { venues: initialVenues, unavailable: initialLoadError } = venueResult;
  
  const rawCity = params.city || headersList.get("x-vercel-ip-city") || "Delhi NCR";
  const userCity = params.city || resolveDisplayCity(rawCity);
  const currentCategory = params.category || "Event venues and stays";
  const canonicalParams = new URLSearchParams();
  if (params.city) canonicalParams.set("city", params.city);
  if (params.category) canonicalParams.set("category", params.category);
  const canonicalPath = `/venues${canonicalParams.size ? `?${canonicalParams.toString()}` : ""}`;

  return (
    <main className="min-h-screen bg-gray-50/50">
      
      {/* 🌟 CENTRALIZED SCHEMA BUILDER (Integrated with RankEngine FAQs) */}
      <SchemaBuilder 
        type="venues_directory"
        data={{ 
          city: userCity, 
          category: currentCategory,
          title: `Venues in ${userCity}`,
          urlPath: canonicalPath,
          description: `Browse ${currentCategory.toLowerCase()} in ${userCity}.`
        }}
        items={initialVenues.slice(0, 10).map((v) => ({
          name: v.propertyName,
          url: `${BASE_URL}/venues/${v.slug || v.id}`,
          image: v.coverImage || v.images?.[0]
        }))}
      />

      {/* The page title must be visible as well as exposed to assistive technology. */}
      <h1 className="container max-w-[1400px] mx-auto px-4 sm:px-6 pt-7 pb-1 text-3xl sm:text-4xl font-black tracking-tight text-slate-900">
        Event venues and stays in {userCity}
      </h1>

      {/* The Client-Side Filter Engine */}
      <VenuesClient
        initialVenues={initialVenues}
        initialLoadError={initialLoadError}
        serverCity={userCity}
        initialParams={params}
      />
    </main>
  );
}
