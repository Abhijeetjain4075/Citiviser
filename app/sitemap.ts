// app/sitemap.ts — Dynamic sitemap for Citiviser
// Generates static core routes + live venue and blog slugs from Firestore.
// Next.js calls this at build time (SSG) and on-demand revalidation.
// Server-only module — do not add a client directive here.

import type { MetadataRoute } from "next";
import { adminDb } from "@/lib/firebaseAdmin";

const BASE_URL = "https://citiviser.vercel.app";

// ── Static core routes ────────────────────────────────────────────────────────
// Priority and changeFrequency are hints to crawlers, not guarantees.
const STATIC_ROUTES: MetadataRoute.Sitemap = [
  {
    url:             `${BASE_URL}/`,
    lastModified:    new Date(),
    changeFrequency: "daily",
    priority:        1.0,
  },
  {
    url:             `${BASE_URL}/venues`,
    lastModified:    new Date(),
    changeFrequency: "hourly",   // new venues can go live any time
    priority:        0.9,
  },
  {
    url:             `${BASE_URL}/blog`,
    lastModified:    new Date(),
    changeFrequency: "daily",
    priority:        0.8,
  },
  {
    url:             `${BASE_URL}/host`,
    lastModified:    new Date(),
    changeFrequency: "monthly",
    priority:        0.7,
  },
  {
    url:             `${BASE_URL}/guest`,
    lastModified:    new Date(),
    changeFrequency: "monthly",
    priority:        0.5,
  },
  {
    url:             `${BASE_URL}/terms`,
    lastModified:    new Date(),
    changeFrequency: "yearly",
    priority:        0.3,
  },
  {
    url:             `${BASE_URL}/privacy`,
    lastModified:    new Date(),
    changeFrequency: "yearly",
    priority:        0.3,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Parse an ISO-8601 date string safely.
 * Falls back to the current date so lastModified is always a valid Date.
 */
function parseDate(value: string | undefined): Date {
  if (!value) return new Date();
  const d = new Date(value);
  // If the string was malformed, new Date() returns Invalid Date (NaN timestamp)
  return isNaN(d.getTime()) ? new Date() : d;
}

// ── Dynamic venue pages ───────────────────────────────────────────────────────

async function getVenueEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await adminDb
      .collection("venues")
      .where("status", "==", "active")   // only live, approved venues
      .select("slug", "updatedAt")        // fetch only the two fields we need
      .get();

    return snap.docs
      .map((doc) => {
        const slug: string | undefined = doc.data().slug;
        // Guard: skip docs that somehow have no slug — would produce a broken URL
        if (!slug || typeof slug !== "string" || slug.trim() === "") return null;

        return {
          url:             `${BASE_URL}/venues/${slug.trim()}`,
          lastModified:    parseDate(doc.data().updatedAt as string | undefined),
          changeFrequency: "weekly" as const,
          priority:        0.85,
        };
      })
      // Remove nulls from the guard above
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch {
    // If Firestore is unreachable (e.g. during a cold build with missing env vars),
    // return an empty array so the sitemap degrades gracefully instead of crashing.
    return [];
  }
}

// ── Dynamic blog pages ────────────────────────────────────────────────────────

async function getBlogEntries(): Promise<MetadataRoute.Sitemap> {
  try {
    const snap = await adminDb
      .collection("blogs")
      .where("status", "==", "published")  // only AI-approved, published posts
      .select("slug", "updatedAt", "publishedAt")
      .get();

    return snap.docs
      .map((doc) => {
        const slug: string | undefined = doc.data().slug;
        if (!slug || typeof slug !== "string" || slug.trim() === "") return null;

        // Use updatedAt for lastModified; fall back to publishedAt, then now
        const dateStr =
          (doc.data().updatedAt as string | undefined) ??
          (doc.data().publishedAt as string | undefined);

        return {
          url:             `${BASE_URL}/blog/${slug.trim()}`,
          lastModified:    parseDate(dateStr),
          changeFrequency: "monthly" as const,
          priority:        0.7,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  } catch {
    return [];
  }
}

// ── Default export ─────────────────────────────────────────────────────────────
// Next.js calls this function and serialises the result to /sitemap.xml.
// Running the two Firestore fetches in parallel keeps build time minimal.

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [venueEntries, blogEntries] = await Promise.all([
    getVenueEntries(),
    getBlogEntries(),
  ]);

  return [
    ...STATIC_ROUTES,
    ...venueEntries,
    ...blogEntries,
  ];
}
