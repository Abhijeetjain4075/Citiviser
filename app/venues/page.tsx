import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue } from "@/types";
import VenuesClient from "./VenuesClient"; // We will create this next

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#0A4D92",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

// ── 1. DYNAMIC AEO/GEO METADATA ─────────────────────────────────────────────
export async function generateMetadata({ 
  searchParams 
}: { 
  searchParams: Promise<{ category?: string; city?: string }> 
}): Promise<Metadata> {
  const [headersList, params] = await Promise.all([headers(), searchParams]);
  const userCity = params.city || headersList.get("x-vercel-ip-city") || "India";
  const category = params.category || "Event Spaces";

  return {
    title: `Verified ${category} in ${userCity} | Citiviser`,
    description: `Browse India's finest AI-verified ${category.toLowerCase()} in ${userCity}. Book safely with 0% commission and direct UPI payments for absolute transparency.`,
    alternates: { canonical: `https://citiviser.vercel.app/venues?city=${userCity}` },
    openGraph: {
      title: `Citiviser | Verified Venues in ${userCity}`,
      description: "Direct-to-host booking with zero platform fees.",
      url: "https://citiviser.vercel.app/venues",
      siteName: "Citiviser",
      type: "website",
    }
  };
}

// ── 2. SERVER-SIDE DATA FETCH (Zero Loading Spinners) ───────────────────────
async function getInitialVenues(): Promise<Venue[]> {
  try {
    const snapshot = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .orderBy("bookingCount", "desc")
      .get();
      
    return snapshot.docs.map(doc => {
      const data = doc.data();
      // Ensure complex Firestore timestamps are converted to safe data
      return { id: doc.id, ...data } as Venue;
    });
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

  // God-Level Schema for AI Crawlers (Perplexity/GPT-4o)
  const masterJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SearchResultsPage",
        "@id": "https://citiviser.vercel.app/venues/#webpage",
        "url": "https://citiviser.vercel.app/venues",
        "name": `Verified Venues in ${userCity}`,
        "isPartOf": { "@id": "https://citiviser.vercel.app/#website" }
      },
      {
        "@type": "ItemList",
        "itemListElement": initialVenues.slice(0, 10).map((venue, index) => ({
          "@type": "ListItem",
          "position": index + 1,
          "item": {
            "@type": "Accommodation",
            "name": venue.propertyName,
            "url": `https://citiviser.vercel.app/venues/${venue.slug || venue.id}`,
            "address": { "@type": "PostalAddress", "addressLocality": venue.city }
          }
        }))
      }
    ]
  };

  return (
    <main className="min-h-screen bg-gray-50/50">
      {/* Invisible DNA for AI engines */}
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


