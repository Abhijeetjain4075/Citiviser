// app/api/seo/index-all/route.ts
//
// Daily IndexNow sweep (see vercel.json). Submits the public, indexable URL set
// to Bing/Yandex: static marketing pages, published venue pages, published
// articles, and city landing pages that actually have published inventory.
//
// Correctness notes (previously wrong):
//   • The route advertised a 2,500-document cap but called listVenues(), which
//     clamps every query to 100 rows — so only the newest 100 venues were ever
//     submitted. Slug-only projections now carry the documented cap.
//   • City URLs were derived from an unfiltered venue sweep, so cities whose
//     only rows were unpublished/unclaimed produced dead landing-page URLs.
//   • Auth-gated routes (/host, /host/listings) are search engines' problem,
//     not indexable content: they are excluded exactly as app/sitemap.ts does.

import { NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/site";
import { submitBulkIndexNow } from "@/lib/indexnow";
import { listPublishedVenueSlugs, listPublishedVenueCities } from "@/db/repo/venues";
import { listPublishedBlogSlugs } from "@/db/repo/blogs";
import { checkCronAuth } from "@/lib/cronAuth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Cap per collection. IndexNow accepts 10,000 URLs per request; 2,500 per
// collection leaves room for the static pages and city URLs inside that budget.
const MAX_DOCS_PER_COLLECTION = 2500;
const MAX_CITY_URLS          = 500;
const MAX_INDEXNOW_URLS      = 9000;

/** Public, indexable routes. Keep in sync with app/sitemap.ts. */
const STATIC_PATHS = [
  "/",
  "/venues",
  "/blog",
  "/about",
  "/contact",
  "/terms",
  "/privacy",
  "/help-center",
] as const;

export async function GET(req: Request) {
  const cronAuth = checkCronAuth(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const baseUrl = getBaseUrl();
  const allUrls: string[] = STATIC_PATHS.map((path) => `${baseUrl}${path}`);

  try {
    const [venues, blogs, cities] = await Promise.all([
      listPublishedVenueSlugs(MAX_DOCS_PER_COLLECTION),
      listPublishedBlogSlugs(MAX_DOCS_PER_COLLECTION),
      listPublishedVenueCities(MAX_CITY_URLS),
    ]);

    let dropped = 0;
    const pushIfRoom = (url: string) => {
      if (allUrls.length < MAX_INDEXNOW_URLS) allUrls.push(url);
      else dropped++;
    };

    for (const venue of venues) {
      if (typeof venue.slug === "string" && venue.slug) pushIfRoom(`${baseUrl}/venues/${venue.slug}`);
    }
    for (const blog of blogs) {
      if (typeof blog.slug === "string" && blog.slug) pushIfRoom(`${baseUrl}/blog/${blog.slug}`);
    }
    for (const city of cities) {
      const slug = city.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (slug) pushIfRoom(`${baseUrl}/${slug}`);
    }

    console.log(`Preparing to send ${allUrls.length} live URLs to IndexNow...`);
    const result = await submitBulkIndexNow(allUrls);

    return NextResponse.json({
      message: `Sent ${allUrls.length} live pages to Bing.`,
      breakdown: {
        staticPages: STATIC_PATHS.length,
        liveVenues: venues.length,
        liveBlogs: blogs.length,
        liveCities: cities.length,
        urlsDropped: dropped,
        cap: MAX_INDEXNOW_URLS,
      },
      bingResponse: result,
    });
  } catch (error: unknown) {
    console.error("[seo] index-all failed:", error instanceof Error ? error.name : typeof error);
    return NextResponse.json({ error: "Failed to compile and submit live DB URL list" }, { status: 500 });
  }
}
