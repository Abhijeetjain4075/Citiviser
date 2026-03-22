// app/sitemap.ts — Dynamic sitemap for Citiviser
import type { MetadataRoute } from "next";
import { adminDb } from "@/lib/firebaseAdmin";

// 🌟 THE RANK ENGINE IMPORT
import { getSpiderwebLinks } from "@/lib/rankEngine";

// 🌟 DOMAIN-AGNOSTIC SETUP
const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";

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

// ── 2. Helper: Safe Date Parser ──────────────────────────────────────────────
/**
 * Safely converts Firestore Timestamps or Strings to a JS Date object.
 */
function parseSafeDate(dateVal: any): Date {
  if (!dateVal) return new Date();
  
  // If it's a Firebase Timestamp object
  if (typeof dateVal.toDate === 'function') {
    return dateVal.toDate();
  }
  
  // If it's a string
  const d = new Date(dateVal);
  return isNaN(d.getTime()) ? new Date() : d;
}

// ── 3. Dynamic Fetchers ──────────────────────────────────────────────────────
async function getVenueEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await adminDb
      .collection("venues")
      .where("status", "==", "active")
      .select("slug", "updatedAt") 
      .get();

    return snap.docs
      .map((doc) => {
        const data = doc.data();
        if (!data.slug || typeof data.slug !== "string") return null;

        return {
          url:             `${BASE_URL}/venues/${data.slug.trim()}`,
          lastModified:    parseSafeDate(data.updatedAt),
          changeFrequency: "weekly" as const,
          priority:        0.85,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch (e) {
    console.error("Sitemap Venues Error:", e);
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
    console.error("Sitemap Blogs Error:", e);
    return [];
  }
}

// ── 4. Programmatic SEO (Spiderweb) Routes ────────────────────────────────────
function getProgrammaticSeoEntries(): MetadataRoute.Sitemap {
  // 🌟 RANK ENGINE: Pulling the exact same strategic cities we targeted in the Footer!
  const spiderLinks = [
    ...getSpiderwebLinks("Jaipur", "Event Space"),
    ...getSpiderwebLinks("Lucknow", "Banquet"),
    ...getSpiderwebLinks("Indore", "Farmhouse")
  ];

  return spiderLinks.map(link => {
    // 🛠️ THE FIX: XML requires ampersands (&) to be safely escaped as &amp;
    // We also encode spaces to %20 to make the URLs perfectly valid for crawlers.
    const safeHref = link.href.replace(/&/g, '&amp;').replace(/ /g, '%20');

    return {
      url: `${BASE_URL}${safeHref.startsWith('/') ? '' : '/'}${safeHref}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.9, // High priority because these are SEO landing pages
    };
  });
}

// ── 5. Main Export ────────────────────────────────────────────────────────────
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Fetch both dynamic collections in parallel for maximum speed
  const [venueEntries, blogEntries] = await Promise.all([
    getVenueEntries(),
    getBlogEntries(),
  ]);

  return [
    ...STATIC_ROUTES,
    ...getProgrammaticSeoEntries(), // 🌟 Injects your City/Category hubs!
    ...venueEntries,
    ...blogEntries,
  ];
}
