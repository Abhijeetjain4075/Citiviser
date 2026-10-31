// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/site";
import { submitBulkIndexNow } from "@/lib/indexnow";
import { listVenues, type VenueListFilter } from "@/db/repo/venues";
import { listPublishedBlogs } from "@/db/repo/blogs";
import { getPublicIndexableUrls } from "@/lib/indexableUrls";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";


// FIX: Cap to a sane upper bound. Previously the route called `.get()` on
// venues/blogs/cities, which fetches the ENTIRE collection in one round-trip.
// On a growing platform, this can hit 100k+ docs and exhaust both the
// function's memory and the IndexNow 10k-URL daily limit. 2500 venues is far
// more than any reasonable initial-indexing batch; paginate beyond that by
// triggering this route multiple times from a coordinator (not done here).
const MAX_DOCS_PER_COLLECTION = 2500;
const MAX_INDEXNOW_URLS       = 9000;

export async function GET(req: Request) {

  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured." }, { status: 500 });
  }

  // 🔒 SECURITY LOCK: Only Vercel Cron can trigger this
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized access. Cron secret required." }, { status: 401 });
  }

  const baseUrl = getBaseUrl();

  // 1. THE FOUNDATION: Core Static Pages
  // A strict public-route allowlist excludes authenticated host/admin/account
  // surfaces from IndexNow. Never advertise a dashboard as indexable content.
  const allUrls: string[] = getPublicIndexableUrls(baseUrl);
  const staticPageCount = allUrls.length;

  try {
    // 2. THE REAL DB SWEEP: Parallel fetching with explicit per-collection cap
    const [venues, blogs] = await Promise.all([
      listVenues({ status: "published", limit: MAX_DOCS_PER_COLLECTION } as VenueListFilter),
      listPublishedBlogs({ limit: MAX_DOCS_PER_COLLECTION }),
    ]);
    // City hubs must be derived from the same claimed/published inventory
    // as venue URLs. Scraped/unclaimed rows are not public bookable inventory.
    const cities = Array.from(new Set(
      venues.map((venue: any) => String(venue.city ?? "").trim()).filter(Boolean)
    ));

    // 3. THE ASSEMBLY: Map the live Firebase data to URLs (with hard cap on
    //    total URLs to stay under IndexNow's daily limit).
    let dropped = 0;
    const pushIfRoom = (url: string) => {
      if (allUrls.length < MAX_INDEXNOW_URLS) allUrls.push(url);
      else dropped++;
    };
    venues.forEach((v: any) => {
      if (typeof v.slug === "string" && v.slug) pushIfRoom(`${baseUrl}/venues/${v.slug}`);
    });
    blogs.forEach((b: any) => {
      if (typeof b.slug === "string" && b.slug) pushIfRoom(`${baseUrl}/blog/${b.slug}`);
    });
    cities.forEach((city: string) => {
      const slug = city.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      if (slug) pushIfRoom(`${baseUrl}/${slug}`);
    });

    // 4. THE PING: Send the combined list to IndexNow
    console.log(`Preparing to send ${allUrls.length} live URLs to IndexNow...`);
    const result = await submitBulkIndexNow(allUrls);

    // 5. THE RECEIPT: Return the exact breakdown of live data
    return NextResponse.json({
      message: `🚀 Success! Sent ${allUrls.length} total live pages to Bing.`,
      breakdown: {
        staticPages: staticPageCount,
        liveVenues: venues.length,
        liveBlogs: blogs.length,
        liveCities: cities.length,
        urlsDropped: dropped,
        cap: MAX_INDEXNOW_URLS,
      },
      bingResponse: result,
    });

  } catch (error: any) {
    console.error("Firebase Indexing Error:", error);
    return NextResponse.json({ error: "Failed to compile and submit live DB URL list" }, { status: 500 });
  }
}