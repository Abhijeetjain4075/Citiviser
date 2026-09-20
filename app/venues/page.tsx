// app/venues/page.tsx — Programmatic SEO Venue Directory
// ARCHITECTURE: Synchronized SchemaBuilder, Unclaimed SEO Bypass, Strict Corporate E-E-A-T

import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { listVenues } from "@/db/repo/venues";
import type { Venue } from "@/types";
import VenuesClient from "./VenuesClient";
import SchemaBuilder from "@/components/SchemaBuilder";
import { generateRankMetadata, compressPayload } from "@/lib/rankEngine";

// ── 1. NEXT.JS INFRASTRUCTURE ─────────────────────────────────────────────
export const dynamic = "force-dynamic"; // Ensures fresh programmatic SEO execution

export const viewport: Viewport = {
  themeColor:   "#0A4D92",
  width:        "device-width",
  initialScale: 1,
};

const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

// ── 2. DYNAMIC METADATA ENGINE (RankEngine Integration) ───────────────────
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string }>;
}): Promise<Metadata> {
  const [headersList, params] = await Promise.all([headers(), searchParams]);
  const rawCity = params.city || headersList.get("x-vercel-ip-city") || "Delhi NCR";
  const userCity = /dalles/i.test(String(rawCity)) ? "Delhi NCR" : rawCity;
  const category = params.category || "Event Spaces";

  // Using rankEngine to build flawless E-E-A-T metadata
  return generateRankMetadata({
    title:       `${category} in ${userCity} | Citiviser`,
    description: `Browse ${category.toLowerCase()} in ${userCity}. Direct with owners. Zero guest commission. Not marked verified until we have actually checked the listing.`,
    urlPath:     `/venues${params.city ? `?city=${encodeURIComponent(params.city)}` : ""}`,
    type:        "website",
    keywords:    [
      `${category.toLowerCase()} in ${userCity}`,
      `book venue ${userCity}`,
      "Citiviser venues",
      "zero commission booking",
      "event spaces Delhi NCR",
      "direct owner booking"
    ],
  });
}
// ── 3. DATA ACQUISITION PIPELINE (The Fuel Pump Catcher) ──────────────────
async function getInitialVenues(): Promise<Venue[]> {
  try {
    // Pull both Active Hosts and Scraped Unclaimed Leads (404 black hole fix)
    const [active, unclaimed] = await Promise.all([
      listVenues({ status: "published" as const, limit: 100 }),
      listVenues({ status: "unclaimed" as any, limit: 100 }),
    ]);
    const rawVenues = [...active, ...unclaimed].map((v) => ({ ...v, id: v.id } as unknown as Venue));
    return (compressPayload(rawVenues) as Venue[]) || [];
  } catch (error) {
    console.error("Venues page fetch error:", error);
    return [];
  }
}
// ── 4. DOM EXECUTION & UI RENDERING ───────────────────────────────────────
export default async function VenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string; q?: string }>;
}) {
  const [headersList, params, initialVenues] = await Promise.all([
    headers(),
    searchParams,
    getInitialVenues(),
  ]);
  
  const rawCity = params.city || headersList.get("x-vercel-ip-city") || "Delhi NCR";
  const userCity = /dalles/i.test(String(rawCity)) ? "Delhi NCR" : rawCity;
  const currentCategory = params.category || "Event Spaces";

  return (
    <main className="min-h-screen bg-gray-50/50">
      
      {/* 🌟 CENTRALIZED SCHEMA BUILDER (Integrated with RankEngine FAQs) */}
      <SchemaBuilder 
        type="venues_directory"
        data={{ 
          city: userCity, 
          category: currentCategory,
          title: `Venues in ${userCity}`,
          urlPath: `/venues${params.city ? `?city=${encodeURIComponent(params.city)}` : ""}`,
          description: `Browse ${currentCategory.toLowerCase()} in ${userCity}.`
        }}
        items={initialVenues.slice(0, 10).map((v) => ({
          name: v.propertyName,
          url: `${BASE_URL}/venues/${v.slug || v.id}`,
          image: v.coverImage || v.images?.[0]
        }))}
      />

      {/* Semantic H1 for screen readers and strict HTML structure */}
      <h1 className="sr-only">
        Event spaces, banquet halls and farmhouses in {userCity}
      </h1>

      {/* The Client-Side Filter Engine */}
      <VenuesClient
        initialVenues={initialVenues}
        serverCity={userCity}
        initialParams={params}
      />
    </main>
  );
}

