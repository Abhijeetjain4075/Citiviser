// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { submitBulkIndexNow } from "@/lib/indexnow";
import { adminDb } from "@/lib/firebaseAdmin";

// FIX: Cap to a sane upper bound. Previously the route called `.get()` on
// venues/blogs/cities, which fetches the ENTIRE collection in one round-trip.
// On a growing platform, this can hit 100k+ docs and exhaust both the
// function's memory and the IndexNow 10k-URL daily limit. 2500 venues is far
// more than any reasonable initial-indexing batch; paginate beyond that by
// triggering this route multiple times from a coordinator (not done here).
const MAX_DOCS_PER_COLLECTION = 2500;
const MAX_INDEXNOW_URLS       = 9000;

export async function GET(req: Request) {

  // 🔒 SECURITY LOCK: Only Vercel Cron can trigger this
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized access. Cron secret required." }, { status: 401 });
  }

  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "CRON_SECRET not configured." }, { status: 500 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

  // 1. THE FOUNDATION: Core Static Pages
  const allUrls: string[] = [
    `${baseUrl}/`,
    `${baseUrl}/venues`,
    `${baseUrl}/blog`,
    `${baseUrl}/host`,
    `${baseUrl}/about`,
    `${baseUrl}/contact`,
    `${baseUrl}/terms`,
    `${baseUrl}/privacy`,
    `${baseUrl}/host/listings`
  ];

  try {
    // 2. THE REAL DB SWEEP: Parallel fetching with explicit per-collection cap
    const [venuesSnapshot, blogsSnapshot, citiesSnapshot] = await Promise.all([
      adminDb.collection("venues").limit(MAX_DOCS_PER_COLLECTION).get(),
      adminDb.collection("blogs").limit(MAX_DOCS_PER_COLLECTION).get(),
      adminDb.collection("cities").limit(MAX_DOCS_PER_COLLECTION).get(),
    ]);

    // 3. THE ASSEMBLY: Map the live Firebase data to URLs (with hard cap on
    //    total URLs to stay under IndexNow's daily limit).
    let dropped = 0;
    const pushIfRoom = (url: string) => {
      if (allUrls.length < MAX_INDEXNOW_URLS) allUrls.push(url);
      else dropped++;
    };
    venuesSnapshot.forEach((doc: any) => {
      const slug = doc.data()?.slug;
      if (typeof slug === "string" && slug) pushIfRoom(`${baseUrl}/venues/${slug}`);
    });
    blogsSnapshot.forEach((doc: any) => {
      const slug = doc.data()?.slug;
      if (typeof slug === "string" && slug) pushIfRoom(`${baseUrl}/blog/${slug}`);
    });
    citiesSnapshot.forEach((doc: any) => {
      const slug = doc.data()?.slug;
      if (typeof slug === "string" && slug) pushIfRoom(`${baseUrl}/venues/city/${slug}`);
    });

    // 4. THE PING: Send the combined list to IndexNow
    console.log(`Preparing to send ${allUrls.length} live URLs to IndexNow...`);
    const result = await submitBulkIndexNow(allUrls);

    // 5. THE RECEIPT: Return the exact breakdown of live data
    return NextResponse.json({
      message: `🚀 Success! Sent ${allUrls.length} total live pages to Bing.`,
      breakdown: {
        staticPages: 9,
        liveVenues: venuesSnapshot.size,
        liveBlogs: blogsSnapshot.size,
        liveCities: citiesSnapshot.size,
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
