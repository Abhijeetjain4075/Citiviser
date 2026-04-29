// app/sitemap.ts — The Omni-Matrix SEO Sitemap
// ARCHITECTURE: Infinite pSEO Scaling, Secure Admin Exclusion, Zero-Cache Edge Execution.

import type { MetadataRoute } from "next";
import { adminDb } from "@/lib/firebaseAdmin";

// 🌟 THE RANK ENGINE IMPORTS
import { 
  getSpiderwebLinks, 
  TARGET_CITIES, 
  VENUE_CATEGORIES_SEO 
} from "@/lib/rankEngine";

// 🌟 CRITICAL CACHE BYPASS: Forces Next.js to fetch fresh DB data on every Google crawl
export const dynamic = "force-dynamic";

// 🌟 UNIFIED DOMAIN CONFIGURATION
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
// ── 1. STATIC CORE ROUTES (100% Secure & Public Only) ────────────────────────
const STATIC_ROUTES: MetadataRoute.Sitemap = [
  { url: `${BASE_URL}/`,          lastModified: new Date(), changeFrequency: "daily",   priority: 1.0 },
  { url: `${BASE_URL}/venues`,    lastModified: new Date(), changeFrequency: "hourly",  priority: 0.9 },
  { url: `${BASE_URL}/blog`,      lastModified: new Date(), changeFrequency: "daily",   priority: 0.8 },
  { url: `${BASE_URL}/host`,      lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
  { url: `${BASE_URL}/guest`,     lastModified: new Date(), changeFrequency: "monthly", priority: 0.5 },
  { url: `${BASE_URL}/about`,     lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
  { url: `${BASE_URL}/contact`,   lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
  { url: `${BASE_URL}/terms`,     lastModified: new Date(), changeFrequency: "yearly",  priority: 0.2 },
  { url: `${BASE_URL}/privacy`,   lastModified: new Date(), changeFrequency: "yearly",  priority: 0.2 },
  // 🔒 SECURITY NOTE: Admin, Dashboard, and Auth routes are mathematically excluded from this array.
];

// ── 2. HELPER: CRASH-PROOF DATE PARSER ───────────────────────────────────────
// Ensures corrupted database timestamps never crash the Google crawler
function parseSafeDate(dateVal: any): Date {
  if (!dateVal) return new Date();
  
  if (typeof dateVal.toDate === 'function') {
    return dateVal.toDate(); // Firebase Timestamp
  }
  
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? new Date() : d;
}
// ── 3. DYNAMIC DATABASE FETCHERS (Memory-Optimized) ──────────────────────────
async function getVenueEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .select("slug", "updatedAt") // Only downloads what is necessary for SEO
      .get();

    return snap.docs
      .map((doc) => {
        const data = doc.data();
        if (!data.slug || typeof data.slug !== "string") return null;

        // Uses the exact singular "/venue/[slug]" route
        return {
          url:             `${BASE_URL}/venue/${data.slug.trim()}`,
          lastModified:    parseSafeDate(data.updatedAt),
          changeFrequency: "weekly" as const,
          priority:        0.85,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch (e) {
    console.error("[Sitemap] Venues Fetch Error:", e);
    return [];
  }
}

async function getBlogEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("status", "==", "published")
      .select("slug", "updatedAt", "publishedAt")
      .get();

    return snap.docs
      .map((doc) => {
        const data = doc.data();
        if (!data.slug || typeof data.slug !== "string") return null;

        const dateSource = data.updatedAt || data.publishedAt;

        return {
          url:             `${BASE_URL}/blog/${data.slug.trim()}`,
          lastModified:    parseSafeDate(dateSource),
          changeFrequency: "monthly" as const,
          priority:        0.7,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch (e) {
    console.error("[Sitemap] Blogs Fetch Error:", e);
    return [];
  }
      }
     // ── 4. PROGRAMMATIC SEO (Spiderweb) GENERATOR ────────────────────────────────
function getProgrammaticSeoEntries(): MetadataRoute.Sitemap {
  const spiderLinks: ReturnType<typeof getSpiderwebLinks> = [];

  // 🌟 EXHAUSTIVE DISCOVERY LOOP
  // Iterates through EVERY city and the top 3 categories in your Rank Engine automatically
  if (TARGET_CITIES && VENUE_CATEGORIES_SEO) {
    TARGET_CITIES.forEach(city => {
      VENUE_CATEGORIES_SEO.slice(0, 3).forEach(category => {
        spiderLinks.push(...getSpiderwebLinks(city, category));
      });
    });
  }

  return spiderLinks.map(link => {
    // Safely encodes spaces to %20 to ensure valid HTTP URLs for Googlebot
    const safeHref = link.href.replace(/ /g, '%20');

    return {
      url: `${BASE_URL}${safeHref.startsWith('/') ? '' : '/'}${safeHref}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9, 
    };
  });
}

// ── 5. MAIN SITEMAP ASSEMBLY ─────────────────────────────────────────────────
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fetch databases in parallel so Vercel Edge functions execute in under 1 second
  const [venueEntries, blogEntries] = await Promise.all([
    getVenueEntries(),
    getBlogEntries(),
  ]);

  // Assembles every public, high-value URL into the final XML file
  return [
    ...STATIC_ROUTES,
    ...getProgrammaticSeoEntries(), 
    ...venueEntries,
    ...blogEntries,
  ];
}
