// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { pingIndexNow } from "@/lib/indexnow";

export async function GET() {
  // Add all your important URLs here
  const urlsToExclude = [
    "https://citiviser.vercel.app/",
    "https://citiviser.vercel.app/venues",
    // Add more if you have them!
  ];

  const results = await Promise.all(urlsToExclude.map(url => pingIndexNow(url)));

  return NextResponse.json({
    message: "Indexing requests sent to Bing/IndexNow",
    results,
  });
}
