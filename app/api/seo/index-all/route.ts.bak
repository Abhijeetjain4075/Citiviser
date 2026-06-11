// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { submitBulkIndexNow } from "@/lib/indexnow";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase"; // 👈 Ensure this points to your Firebase config file

export async function GET(req: Request) {
  
  // 🔒 SECURITY LOCK: Only Vercel Cron can trigger this
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized access. Cron secret required." }, { status: 401 });
  }

  const baseUrl = "https://citiviser.vercel.app";
  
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
    // 2. THE REAL DB SWEEP: Parallel fetching from Firestore
    // This fetches all documents from these collections at the exact same time
    const [venuesSnapshot, blogsSnapshot, citiesSnapshot] = await Promise.all([
      getDocs(collection(db, "venues")),
      getDocs(collection(db, "blogs")),
      getDocs(collection(db, "cities"))
    ]);

    // 3. THE ASSEMBLY: Map the live Firebase data to URLs
    venuesSnapshot.forEach((doc) => {
      const data = doc.data();
      if (data.slug) allUrls.push(`${baseUrl}/venues/${data.slug}`);
    });

    blogsSnapshot.forEach((doc) => {
      const data = doc.data();
      if (data.slug) allUrls.push(`${baseUrl}/blog/${data.slug}`);
    });

    citiesSnapshot.forEach((doc) => {
      const data = doc.data();
      if (data.slug) allUrls.push(`${baseUrl}/venues/city/${data.slug}`);
    });

    // 4. THE PING: Send the massive combined list to Bing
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
      },
      bingResponse: result,
    });
    
  } catch (error) {
    console.error("Firebase Indexing Error:", error);
    return NextResponse.json({ error: "Failed to compile and submit live DB URL list" }, { status: 500 });
  }
}
