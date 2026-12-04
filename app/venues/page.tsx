// app/venues/page.tsx — Programmatic SEO Venue Directory
// ARCHITECTURE: Synchronized SchemaBuilder, Unclaimed SEO Bypass, Strict Corporate E-E-A-T

import type { Metadata, Viewport } from "next";
import { getBaseUrl } from "@/lib/site";
import { headers } from "next/headers";
import { listPublicDirectoryVenues, type PublicDirectoryVenue } from "@/db/repo/venues";
import type { Venue } from "@/types";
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
  const category = params.category || "Event Spaces";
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
      "event spaces Delhi NCR", "event spaces India",
      "direct owner booking"
    ],
  });
}
// ── 3. DATA ACQUISITION PIPELINE (The Fuel Pump Catcher) ──────────────────
type VenueInventoryState = "available" | "empty" | "unavailable";

/**
 * Map a guest-safe directory row onto the UI venue shape.
 *
 * The row deliberately carries no host contact or payment columns
 * (PUBLIC_DIRECTORY_COLUMNS); this is the only place the UI names
 * (`category`, `capacity`, numeric `price`) are derived from database names.
 * The previous `as unknown as Venue` cast left `category` undefined, which is
 * why the property-type badge never rendered on a real listing.
 */
function toDirectoryVenue(row: PublicDirectoryVenue): Venue {
  return {
    id:             row.id,
    slug:           row.slug ?? undefined,
    propertyName:   row.propertyName,
    description:    "",
    shortDesc:      row.shortDesc ?? null,
    category:       row.propertyType,
    listingType:    row.listingType === "Stay" || row.listingType === "Venue" ? row.listingType : undefined,
    city:           row.city ?? "",
    state:          row.state ?? undefined,
    price:          Number(row.price),
    priceUnit:      row.priceUnit === "day" || row.priceUnit === "night" || row.priceUnit === "event" || row.priceUnit === "hour"
                      ? row.priceUnit
                      : undefined,
    capacity:       row.maxGuestCapacity ?? undefined,
    minGuestCapacity: row.minGuestCapacity ?? undefined,
    maxGuestCapacity: row.maxGuestCapacity ?? undefined,
    coverImage:     row.coverImage ?? undefined,
    images:         row.images ?? [],
    amenities:      row.amenities ?? [],
    cancellationPolicy: row.cancellationPolicy ?? undefined,
    verified:       row.verified,
    featured:       row.featured,
    status:         row.status,
    createdAt:      row.createdAt,
  };
}

interface InitialVenueInventory {
  venues: Venue[];
  state: VenueInventoryState;
}

async function getInitialVenues(): Promise<InitialVenueInventory> {
  try {
    // Public directory: published host-claimed listings only. Unclaimed or
    // scraped rows are intentionally excluded from bookable public inventory.
    // The projection is what keeps host contact and payment columns out of the
    // anonymous client payload — see PUBLIC_DIRECTORY_COLUMNS.
    const active = await listPublicDirectoryVenues(100);
    const rawVenues = active.map(toDirectoryVenue);
    const venues = (compressPayload(rawVenues) as Venue[]) || [];
    return { venues, state: venues.length > 0 ? "available" : "empty" };
  } catch (error) {
    console.error("Venues page fetch error:", error);
    // Do not misreport a database outage as a genuinely empty catalogue.
    return { venues: [], state: "unavailable" };
  }
}
// ── 4. DOM EXECUTION & UI RENDERING ───────────────────────────────────────
export default async function VenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string; q?: string }>;
}) {
  const [headersList, params, inventory] = await Promise.all([
    headers(),
    searchParams,
    getInitialVenues(),
  ]);
  const { venues: initialVenues, state: inventoryState } = inventory;
  
  const rawCity = params.city || headersList.get("x-vercel-ip-city") || "Delhi NCR";
  const displayCity = params.city || resolveDisplayCity(rawCity);
  // The heading, schema and client filter must describe inventory that exists.
  // A geo-derived city with no listings would otherwise label an all-cities
  // grid as that city (and crawlers, which send no geo header, always resolve
  // to the fallback city). Fall back to the country-wide view instead.
  const cityHasInventory = initialVenues.some((v) => v.city === displayCity);
  const userCity = cityHasInventory ? displayCity : "India";
  const currentCategory = params.category || "Event Spaces";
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

      {/* A visible page title. The directory used to begin with a filter bar
          because its only <h1> was sr-only: crawlers had a title, people did not. */}
      <div className="page-container pt-8">
        <h1 className="font-display text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
          Venues &amp; event spaces in {userCity}
        </h1>
        <p className="mt-1 text-sm font-semibold text-slate-600">
          Host-quoted listings only. Request a quote directly from the host — Citiviser takes ₹0 guest commission.
        </p>
      </div>

      {/* The Client-Side Filter Engine */}
      <VenuesClient
        initialVenues={initialVenues}
        inventoryState={inventoryState}
        serverCity={userCity}
        initialParams={params}
      />
    </main>
  );
}
