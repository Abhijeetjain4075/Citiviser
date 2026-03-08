// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { submitBulkIndexNow } from "@/lib/indexnow";
// import { db } from "@/lib/db"; // Uncomment this when connecting your database

export async function GET() {
  const baseUrl = "https://citiviser.vercel.app";

  // 1. List every static page on your site
  const allUrls = [
    `${baseUrl}/`,
    `${baseUrl}/venues`,
    `${baseUrl}/blog`,
    `${baseUrl}/host`,
    `${baseUrl}/host/listings`,
    `${baseUrl}/host/bookings`,
    `${baseUrl}/terms`,
    `${baseUrl}/privacy`
  ];

  // 2. Fetch all dynamic venue pages from your database
  try {
    // ⚠️ Replace this block with your actual database query
    // const venues = await db.venue.findMany({ select: { slug: true } });
    // venues.forEach(venue => {
    //   allUrls.push(`${baseUrl}/venues/${venue.slug}`);
    // });
    
    // 3. Send the entire list to Bing in ONE massive request
    const result = await submitBulkIndexNow(allUrls);

    return NextResponse.json({
      message: `Successfully prepared ${allUrls.length} pages for IndexNow`,
      urlsSubmitted: allUrls,
      bingResponse: result,
    });
    
  } catch (error) {
    return NextResponse.json({ error: "Failed to submit bulk URLs" }, { status: 500 });
  }
}
