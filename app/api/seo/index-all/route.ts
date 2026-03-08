// app/api/seo/index-all/route.ts
import { NextResponse } from "next/server";
import { submitBulkIndexNow } from "@/lib/indexnow";

// ⚠️ IMPORT YOUR DATABASE CLIENT HERE
// Example: import prisma from "@/lib/db"; 

// 👇 Note the added `req: Request` parameter
export async function GET(req: Request) {
  
  // 🔒 SECURITY LOCK: Only allow Vercel Cron to run this route
  const authHeader = req.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized access. Cron secret required." }, { status: 401 });
  }

  const baseUrl = "https://citiviser.vercel.app";
  
  // 1. THE FOUNDATION: All your static pages
  const allUrls: string[] = [
    `${baseUrl}/`,
    `${baseUrl}/venues`,
    `${baseUrl}/blog`,
    `${baseUrl}/host`,
    `${baseUrl}/about`,
    `${baseUrl}/contact`,
    `${baseUrl}/terms`,
    `${baseUrl}/privacy`
  ];

  try {
    // 2. THE SWEEP: Fetch everything from the DB at the exact same time
    // We use Promise.all so your API route runs lightning fast
    
    /* ⚠️ UNCOMMENT THIS BLOCK WHEN YOUR DB IS CONNECTED ⚠️
    const [venues, blogs, cities] = await Promise.all([
      prisma.venue.findMany({ select: { slug: true } }),
      prisma.blog.findMany({ select: { slug: true } }),
      prisma.city.findMany({ select: { slug: true } })
    ]);
    */

    // 👇 DUMMY DATA (Replace this with the actual DB call above)
    const venues = [{ slug: "taj-banquet" }, { slug: "royal-farmhouse" }];
    const blogs = [{ slug: "top-10-wedding-venues-2026" }, { slug: "how-to-book-a-farmhouse" }];
    const cities = [{ slug: "delhi" }, { slug: "gurugram" }];
    // 👆 DUMMY DATA

    // 3. THE ASSEMBLY: Map the database slugs to real URLs
    
    // Add all Venues
    venues.forEach(venue => {
      allUrls.push(`${baseUrl}/venues/${venue.slug}`);
    });

    // Add all Blog Posts
    blogs.forEach(blog => {
      allUrls.push(`${baseUrl}/blog/${blog.slug}`);
    });

    // Add all City/Location Pages
    cities.forEach(city => {
      allUrls.push(`${baseUrl}/venues/city/${city.slug}`);
    });

    // Add any other dynamic pages here (e.g., Host Profiles)
    // const hosts = await prisma.host.findMany(...);
    // hosts.forEach(host => allUrls.push(`${baseUrl}/host/${host.username}`));


    // 4. THE PING: Send the massive combined list to Bing
    console.log(`Preparing to send ${allUrls.length} URLs to IndexNow...`);
    const result = await submitBulkIndexNow(allUrls);

    // 5. THE RECEIPT: Show the success message in the browser
    return NextResponse.json({
      message: `🚀 Success! Sent ${allUrls.length} total pages to Bing.`,
      breakdown: {
        staticPages: 8,
        venues: venues.length,
        blogs: blogs.length,
        cities: cities.length,
      },
      urlsSubmitted: allUrls,
      bingResponse: result,
    });
    
  } catch (error) {
    console.error("Master Indexing Error:", error);
    return NextResponse.json({ error: "Failed to compile and submit Master URL list" }, { status: 500 });
  }
  }
