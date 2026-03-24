import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase'; 
import { collection, query, where, getDocs } from 'firebase/firestore';

// 🚨 THE SHIELD: Forces Vercel to skip this during the build phase to prevent errors
export const dynamic = 'force-dynamic';

export async function GET() {
  const baseUrl = 'https://citiviser.vercel.app';
  
  // Start building the XML framework
  let rss = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0">
    <channel>
      <title>Citiviser Newsroom</title>
      <link>${baseUrl}</link>
      <description>Official announcements, platform updates, and verified event venues across India.</description>`;

  try {
    // 🐍 THE STRIKE: Uses the public client SDK (no admin keys required)
    const blogsRef = collection(db, 'blogs');
    const q = query(blogsRef, where('status', '==', 'published'));
    const snap = await getDocs(q);

    // Loop through the published posts
    snap.forEach((doc) => {
      const data = doc.data();
      
      // Safety net: Handle both Firebase Timestamps and standard ISO string dates
      let dateStr = new Date().toISOString();
      if (data.publishedAt) {
        dateStr = data.publishedAt?.toDate ? data.publishedAt.toDate().toISOString() : data.publishedAt;
      } else if (data.createdAt) {
        dateStr = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt;
      }
      
      rss += `
      <item>
        <title><![CDATA[${data.title || 'Citiviser Update'}]]></title>
        <link>${baseUrl}/blog/${data.slug || doc.id}</link>
        <pubDate>${new Date(dateStr).toUTCString()}</pubDate>
      </item>`;
    });
  } catch (error) {
    console.error("RSS Feed Error:", error);
    // Silent fail ensures the XML structure stays intact even if Firebase blinks
  }

  // Close the XML tags
  rss += `
    </channel>
  </rss>`;

  // 🚀 THE SEO BOOST: Return XML with Edge Caching
  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/xml',
      'Cache-Control': 's-maxage=3600, stale-while-revalidate', // Caches for 1 hour
    },
  });
}
