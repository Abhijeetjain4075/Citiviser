import { adminDb } from '@/lib/firebaseAdmin';
import { NextResponse } from 'next/server';

export async function GET() {
  const baseUrl = 'https://citiviser.vercel.app';
  
  // Start building the XML
  let rss = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0">
    <channel>
      <title>Citiviser Blog</title>
      <link>${baseUrl}</link>
      <description>Latest event venue insights and booking tips across India.</description>`;

  try {
    // Fetch your published blogs
    const snap = await adminDb
      .collection('blogs')
      .where('status', '==', 'published')
      .get();

    // Loop through them and add them to the feed
    snap.docs.forEach((doc) => {
      const data = doc.data();
      const dateStr = data.updatedAt || data.publishedAt || new Date().toISOString();
      
      rss += `
      <item>
        <title><![CDATA[${data.title || 'Citiviser Update'}]]></title>
        <link>${baseUrl}/blog/${data.slug}</link>
        <pubDate>${new Date(dateStr).toUTCString()}</pubDate>
      </item>`;
    });
  } catch (error) {
    console.error("RSS Feed Error:", error);
  }

  // Close the XML tags
  rss += `
    </channel>
  </rss>`;

  // Return it as an XML file
  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/xml',
    },
  });
}
