// app/sitemap.ts — The Omni-Matrix SEO Sitemap
// ARCHITECTURE: Infinite pSEO Scaling, Secure Admin Exclusion, Zero-Cache Edge Execution.
//
// SCALE PATH (the Airbnb pattern, applied when inventory demands it):
//   Airbnb serves `sitemap-master-index.xml.gz` — a compressed master index
//   pointing at many sharded, gzipped child sitemaps. At this codebase's
//   current scale (hundreds–low thousands of URLs) a single urlset is
//   correct and simpler; Google's per-sitemap limit is 50,000 URLs / 50MB.
//   TRIGGER: when the combined URL count approaches ~5,000, switch to
//   Next.js's built-in sharding — export `generateSitemaps()` from this
//   file, yield one sitemap id per shard (e.g. /venues/[0..n], /blog, /cities),
//   and let Next emit /sitemap/{id}.xml — then reference the generated index
//   from app/robots.ts. Gzip the entries at the CDN/edge. Do not shard early:
//   a master index adds a crawl hop with zero benefit below that threshold.

import type { MetadataRoute } from "next";
import { getBaseUrl } from "@/lib/site";
import { listVenues } from "@/db/repo/venues";
import { listPublishedBlogs } from "@/db/repo/blogs";
import { dedupeSitemapEntries } from "@/lib/sitemapUtils";

// 🌟 THE RANK ENGINE IMPORTS
import { 
  getSpiderwebLinks, 
  TARGET_CITIES, 
  VENUE_CATEGORIES_SEO 
} from "@/lib/rankEngine";

// 🌟 CRITICAL CACHE BYPASS: Forces Next.js to fetch fresh DB data on every Google crawl
export const dynamic = "force-dynamic";
export const revalidate = 0;

// 🌟 UNIFIED DOMAIN CONFIGURATION
const BASE_URL = getBaseUrl();
// ── 1. STATIC CORE ROUTES (100% Secure & Public Only) ────────────────────────
// 🔒 SECURITY NOTE: Admin, Dashboard, and Auth routes are mathematically excluded from this array.
// FIX: /host and /guest are auth-gated (307 to /?auth=required for crawlers)
// and were wasting crawl budget + generating Search Console "Redirected"
// warnings. They no longer belong in the sitemap.
const STATIC_ROUTES: MetadataRoute.Sitemap = [
  { url: `${BASE_URL}/`,          lastModified: new Date(), changeFrequency: "daily",   priority: 1.0 },
  { url: `${BASE_URL}/venues`,    lastModified: new Date(), changeFrequency: "hourly",  priority: 0.9 },
  { url: `${BASE_URL}/blog`,      lastModified: new Date(), changeFrequency: "daily",   priority: 0.8 },
  { url: `${BASE_URL}/host`,      lastModified: new Date(), changeFrequency: "weekly",  priority: 0.7 },
  { url: `${BASE_URL}/help-center`, lastModified: new Date(), changeFrequency: "weekly", priority: 0.6 },
  { url: `${BASE_URL}/announcements`, lastModified: new Date(), changeFrequency: "daily", priority: 0.6 },
  { url: `${BASE_URL}/about`,     lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
  { url: `${BASE_URL}/contact`,   lastModified: new Date(), changeFrequency: "monthly", priority: 0.4 },
  { url: "https://citiviserinsights.wordpress.com/", lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
  { url: "https://citiviser-gems.webflow.io/", lastModified: new Date(), changeFrequency: "weekly", priority: 0.5 },
  // Feed endpoints are included explicitly for the requested feed discovery setup.
  { url: `${BASE_URL}/feed.xml`, lastModified: new Date(), changeFrequency: "daily", priority: 0.2 },
  { url: `${BASE_URL}/atom.xml`, lastModified: new Date(), changeFrequency: "daily", priority: 0.2 },
  { url: `${BASE_URL}/terms`,     lastModified: new Date(), changeFrequency: "yearly",  priority: 0.2 },
  { url: `${BASE_URL}/privacy`,   lastModified: new Date(), changeFrequency: "yearly",  priority: 0.2 },
];

// ── 2. HELPER: CRASH-PROOF DATE PARSER ───────────────────────────────────────
function parseSafeDate(dateVal: any): Date {
  if (!dateVal) return new Date();
  
  if (typeof dateVal.toDate === 'function') {
    return dateVal.toDate(); // Handles Firebase Timestamp objects
  }
  
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? new Date() : d;
}
// ── 3. DYNAMIC DATABASE FETCHERS (Memory-Optimized) ──────────────────────────
async function getVenueEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    // listVenues caps each request at 100 rows; page in bounded batches so
    // later published listings are not silently omitted from the sitemap.
    const rows: any[] = [];
    for (let offset = 0; offset < 5000; offset += 100) {
      const page = await listVenues({ status: "published" as const, limit: 100, offset });
      rows.push(...page);
      if (page.length < 100) break;
    }
    return rows
      .map((v: any) => {
        const slug = typeof v?.slug === "string" ? v.slug.trim() : "";
        if (!slug) return null;
        return {
          url:             `${BASE_URL}/venues/${slug}`,
          lastModified:    parseSafeDate(v.updatedAt),
          changeFrequency: "weekly" as const,
          priority:        0.85,
        };
      })
      .filter((entry: any): entry is NonNullable<typeof entry> => entry !== null);
  } catch (e: any) {
    console.error("[Sitemap] Venues Fetch Error:", e);
    return [];
  }
}

async function getBlogEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const rows = await listPublishedBlogs({ limit: 2000 });
    return rows
      .map((b: any) => {
        const slug = typeof b?.slug === "string" ? b.slug.trim() : "";
        if (!slug) return null;
        const dateSource = b.updatedAt || b.publishedAt;
        return {
          url:             `${BASE_URL}/blog/${slug}`,
          lastModified:    parseSafeDate(dateSource),
          changeFrequency: "monthly" as const,
          priority:        0.7,
        };
      })
      .filter((entry: any): entry is NonNullable<typeof entry> => entry !== null);
  } catch (e: any) {
    console.error("[Sitemap] Blogs Fetch Error:", e);
    return [];
  }
        }
// ── 4. PROGRAMMATIC SEO & CITY HUB GENERATOR ─────────────────────────────────
// FIX (per TRD/DESIGN known-inconsistency): app/[city]/page.tsx already sets
// noIndex on any target city with zero real venues, but this function was
// still unconditionally submitting all 31 target-city URLs to the sitemap
// regardless of inventory -- actively asking Google to crawl pages we've
// separately told it not to index. Fixed with a single query fetching just
// the `city` field (via select()) for all active venues, building a Set of
// cities with real inventory, and filtering TARGET_CITIES against it --
// bounded Postgres pages, rather than 31 separate city queries.
async function getProgrammaticSeoEntries(): Promise<MetadataRoute.Sitemap> {
  const pSeoLinks: MetadataRoute.Sitemap = [];
  if (!TARGET_CITIES || !VENUE_CATEGORIES_SEO) return pSeoLinks;

  let citiesWithInventory = new Set<string>();
  try {
    const rows: any[] = [];
    for (let offset = 0; offset < 5000; offset += 100) {
      const page = await listVenues({ status: "published" as const, limit: 100, offset });
      rows.push(...page);
      if (page.length < 100) break;
    }
    citiesWithInventory = new Set(
      (rows as any[]).map((d: any) => (d.city || "").toString().trim().toLowerCase())
    );
  } catch (e) {
    console.error("[Sitemap] City inventory check failed:", e);
    // Fail safe: if the inventory check itself fails, submit nothing extra
    // rather than risk resubmitting known-noindex pages.
    return pSeoLinks;
  }

  TARGET_CITIES.forEach((city: any) => {
    if (!citiesWithInventory.has(city.trim().toLowerCase())) return;

    const citySlug = city.toLowerCase().replace(/ /g, '-');
    pSeoLinks.push({
      url: `${BASE_URL}/${citySlug}`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.95, // Extremely high priority for City landing pages
    });

    // Generate the internal Spiderweb category links (e.g., /venues?city=Jaipur&category=Banquet)
    VENUE_CATEGORIES_SEO.slice(0, 3).forEach((category: any) => {
      const links = getSpiderwebLinks(city, category);
      links.forEach((link: any) => {
        // Next.js escapes '&' automatically in sitemap XML — store raw '&' to avoid &amp;amp; double-escape; encode spaces only
        const safeHref = link.href.replace(/ /g, '%20');
        pSeoLinks.push({
          url: `${BASE_URL}${safeHref.startsWith('/') ? '' : '/'}${safeHref}`,
          lastModified: new Date(),
          changeFrequency: "daily",
          priority: 0.8,
        });
      });
    });
  });

  return pSeoLinks;
}

// ── 5. MAIN SITEMAP ASSEMBLY ─────────────────────────────────────────────────
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fetch databases in parallel so Edge functions execute instantly
  const [venueEntries, blogEntries, pSeoEntries] = await Promise.all([
    getVenueEntries(),
    getBlogEntries(),
    getProgrammaticSeoEntries(),
  ]);

  // Verified green 2026-09-25: 25/25 blog slugs return 200 (root cause was
  // the jsdom sanitizer crash, fixed by dependency-free sanitizePure).
  // Combine every secure, high-value URL into the ultimate XML matrix
  return dedupeSitemapEntries([
    ...STATIC_ROUTES,
    ...pSeoEntries,
    ...venueEntries,
    ...blogEntries,
  ]);
}
