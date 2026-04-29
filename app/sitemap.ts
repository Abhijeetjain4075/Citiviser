// app/sitemap.ts — Dynamic God-Level Sitemap for Citiviser
// ARCHITECTURE: Edge-Optimized, Parallel Fetching, Strict Type Safety
import type { MetadataRoute } from "next";
import { adminDb } from "@/lib/firebaseAdmin";

// 🌟 THE RANK ENGINE IMPORTS
// We securely import only the routing arrays and generators needed for the sitemap.
import { 
  getSpiderwebLinks, 
  TARGET_CITIES, 
  VENUE_CATEGORIES_SEO 
} from "@/lib/rankEngine";

// 🌟 UNIFIED DOMAIN CONFIGURATION
// Matches feed.xml and layout.tsx perfectly. 
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";
// ── 1. Static Core Routes ────────────────────────────────────────────────────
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
];

// ── 2. Helper: Safe Date Parser (Prevents XML "Invalid Date" Crashes) ────────
function parseSafeDate(dateVal: any): Date {
  if (!dateVal) return new Date();
  
  if (typeof dateVal.toDate === 'function') {
    return dateVal.toDate();
  }
  
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? new Date() : d;
}
// ── 3. Dynamic Fetchers ──────────────────────────────────────────────────────
async function getVenueEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    // 🔒 SECURITY: .select() ensures we don't leak or download heavy PII/Image data
    const snap = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .select("slug", "updatedAt") 
      .get();

    return snap.docs
      .map((doc) => {
        const data = doc.data();
        if (!data.slug || typeof data.slug !== "string") return null;

        // Matches the singular routing in [city]/page.tsx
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
// ── 4. Programmatic SEO (Spiderweb) Routes ────────────────────────────────────
function getProgrammaticSeoEntries(): MetadataRoute.Sitemap {
  const spiderLinks: ReturnType<typeof getSpiderwebLinks> = [];

  // 🌟 INFINITE SCALABILITY LOOP
  // Dynamically generates URLs for every City and Category defined in the Rank Engine
  TARGET_CITIES.forEach(city => {
    // We take the top 3 categories per city to prevent Google crawl budget bloat
    VENUE_CATEGORIES_SEO.slice(0, 3).forEach(category => {
      spiderLinks.push(...getSpiderwebLinks(city, category));
    });
  });

  return spiderLinks.map(link => {
    // Next.js handles XML character escaping natively.
    // We only URL-encode spaces (%20) to ensure strict HTTP validity.
    const safeHref = link.href.replace(/ /g, '%20');

    return {
      url: `${BASE_URL}${safeHref.startsWith('/') ? '' : '/'}${safeHref}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9, 
    };
  });
}

// ── 5. Main Export (Parallel Execution) ───────────────────────────────────────
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fetch both dynamic collections in parallel for maximum edge execution speed
  const [venueEntries, blogEntries] = await Promise.all([
    getVenueEntries(),
    getBlogEntries(),
  ]);

  return [
    ...STATIC_ROUTES,
    ...getProgrammaticSeoEntries(), // Injects the dynamically mapped City Hubs
    ...venueEntries,
    ...blogEntries,
  ];
}
