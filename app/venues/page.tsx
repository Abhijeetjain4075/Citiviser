// app/venues/page.tsx — Venue listing page
// FIXES: BASE_URL casing, userScalable:false removed, orderBy removed

import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { adminDb } from "@/lib/firebaseAdmin";
import type { Venue } from "@/types";
import VenuesClient from "./VenuesClient";
import { generateRankMetadata, generateGodLevelSchema, compressPayload } from "@/lib/rankEngine";

export const dynamic = "force-dynamic";

// FIX: removed userScalable:false and maximumScale:1 — accessibility violation
export const viewport: Viewport = {
  themeColor:   "#0A4D92",
  width:        "device-width",
  initialScale: 1,
};

// FIX: corrected domain casing (.app not .com)
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; city?: string }>;
}): Promise<Metadata> {
  const [headersList, params] = await Promise.all([headers(), searchParams]);
  const userCity = params.city || headersList.get("x-vercel-ip-city") || "India";
  const category = params.category || "Event Spaces";

  return generateRankMetadata({
    title:       `Verified ${category} in ${userCity} | Book Instantly on Citiviser`,
    description: `Browse AI-verified ${category.toLowerCase()} in ${userCity}. Transparent pricing, instant UPI booking, zero commission. Banquet halls, farmhouses, resorts & more.`,
    urlPath:     `/venues${params.city ? `?city=${encodeURIComponent(params.city)}` : ""}`,
    keywords:    [
      `${category.toLowerCase()} in ${userCity}`,
      `book venue ${userCity}`,
      "Citiviser venues",
      "zero commission booking",
      "verified event spaces",
    ],
  });
}

// FIX: removed orderBy("bookingCount") — causes silent failure without composite index
async function getInitialVenues(): Promise<Venue[]> {
  try {
    const snapshot = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .limit(100)
      .get();

    const rawVenues = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
    } as Venue));

    return (compressPayload(rawVenues) as Venue[]) || [];
  } catch (error) {
    console.error("Venues page fetch error:", error);
    return [];
  }
}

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

  const userCity = params.city || headersList.get("x-vercel-ip-city") || "India";

  const breadcrumbSchema = generateGodLevelSchema({
    type:        "Breadcrumb",
    title:       "Venues",
    description: "Venues",
    urlPath:     "/venues",
    breadcrumbs: [
      { name: "Home",                    url: "/" },
      { name: `Venues in ${userCity}`,   url: `/venues?city=${encodeURIComponent(userCity)}` },
    ],
  });

  const masterJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SearchResultsPage",
        "@id":   `${BASE_URL}/venues/#webpage`,
        "url":   `${BASE_URL}/venues`,
        "name":  `Verified Venues in ${userCity}`,
        "isPartOf": { "@id": `${BASE_URL}/#website` },
      },
      {
        "@type": "ItemList",
        "itemListElement": initialVenues.slice(0, 10).map((venue, index) => ({
          "@type":    "ListItem",
          "position": index + 1,
          "item": {
            "@type":   "Accommodation",
            "name":    venue.propertyName,
            "url":     `${BASE_URL}/venues/${venue.slug || venue.id}`,
            "address": { "@type": "PostalAddress", "addressLocality": venue.city },
          },
        })),
      },
    ],
  };

  return (
    <main className="min-h-screen bg-gray-50/50">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(masterJsonLd) }}
      />
      <h1 className="sr-only">
        AI Verified Event Spaces, Banquet Halls and Farmhouses in {userCity}
      </h1>
      <VenuesClient
        initialVenues={initialVenues}
        serverCity={userCity}
        initialParams={params}
      />
    </main>
  );
}

