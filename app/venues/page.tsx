import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue } from "@/types";
import VenuesClient from "./VenuesClient"; 

// 🌟 THE RANK ENGINE IMPORTS
import { generateRankMetadata, generateGodLevelSchema, compressPayload } from "@/lib/rankEngine";

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#0A4D92",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// 🌟 DOMAIN-AGNOSTIC SETUP: Pulls from environment variables
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://Citiviser.vercel.com";

// ── 1. DYNAMIC AEO/GEO METADATA ─────────────────────────────────────────────
export async function generateMetadata({ 
  searchParams 
}: { 
  searchParams: Promise<{ category?: string; city?: string }> 
}): Promise<Metadata> {
  const [headersList, params] = await Promise.all([headers(), searchParams]);
  const userCity = params.city || headersList.get("x-vercel-ip-city") || "India";
  const category = params.category || "Event Spaces";

  // 🌟 RANK ENGINE: Dynamic generation based on search params
  return generateRankMetadata({
    title: `Verified ${category} in ${userCity}`,
    description: `Browse India's finest AI-verified ${category.toLowerCase()} in ${userCity}. Book safely with 0% commission and direct UPI payments for absolute transparency.`,
    urlPath: `/venues${params.city ? `?city=${encodeURIComponent(params.city)}` : ""}`,
    keywords: [`${category.toLowerCase()} in ${userCity}`, "Citiviser venues", "zero commission booking", "verified spaces"],
  });
}

// ── 2. SERVER-SIDE DATA FETCH (Zero Loading Spinners) ───────────────────────
async function getInitialVenues(): Promise<Venue[]> {
  try {
    const snapshot = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .orderBy("bookingCount", "desc")
      .get();
      
    const rawVenues = snapshot.docs.map(doc => {
      const data = doc.data();
      // Ensure complex Firestore timestamps are converted to safe data
      return { id: doc.id, ...data } as Venue;
    });

    // 🌟 GHO: Compress the payload before sending it to the Client Component
    return compressPayload(rawVenues) || [];
  } catch (error) {
    console.error("Server fetch error:", error);
    return [];
  }
}

// ── 3. THE MASTER SERVER COMPONENT ──────────────────────────────────────────
export default async function VenuesPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string; q?: string }>;
}) {
  const [headersList, params, initialVenues] = await Promise.all([
    headers(), 
    searchParams,
    getInitialVenues()
  ]);
  
  const userCity = params.city || headersList.get("x-vercel-ip-city") || "India";

  // 🌟 RANK ENGINE: Add Breadcrumb schema for directory structure
  const breadcrumbSchema = generateGodLevelSchema({
    type: "Breadcrumb",
    title: "Venues", // Dummy data for type safety
    description: "Venues", 
    urlPath: "/venues",
    breadcrumbs: [
      { name: "Home", url: "/" },
      { name: `Venues in ${userCity}`, url: `/venues?city=${encodeURIComponent(userCity)}` }
    ]
  });

  // God-Level Schema for AI Crawlers (Perplexity/GPT-4o)
  // Kept manual as RankEngine doesn't explicitly type "SearchResultsPage"
  const masterJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SearchResultsPage",
        "@id": `${BASE_URL}/venues/#webpage`,
        "url": `${BASE_URL}/venues`,
        "name": `Verified Venues in ${userCity}`,
        "isPartOf": { "@id": `${BASE_URL}/#website` }
      },
      {
        "@type": "ItemList",
        "itemListElement": initialVenues.slice(0, 10).map((venue: any, index: number) => ({
          "@type": "ListItem",
          "position": index + 1,
          "item": {
            "@type": "Accommodation",
            "name": venue.propertyName,
            "url": `${BASE_URL}/venues/${venue.slug || venue.id}`,
            "address": { "@type": "PostalAddress", "addressLocality": venue.city }
          }
        }))
      }
    ]
  };

  return (
    <main className="min-h-screen bg-gray-50/50">
      {/* Invisible DNA for AI engines */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(masterJsonLd) }} />
      <h1 className="sr-only">AI Verified Event Spaces and Premium Stays in {userCity}</h1>
      
      {/* Pass initial data to the Client Component so there is NO loading lag */}
      <VenuesClient 
        initialVenues={initialVenues} 
        serverCity={userCity} 
        initialParams={params} 
      />
    </main>
  );
}

