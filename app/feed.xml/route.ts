import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

// 🌟 FORCED DYNAMISM: Ensures Vercel edge nodes generate fresh XML on every request
export const dynamic = 'force-dynamic';

export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://citiviser.vercel.app';
  const now = new Date().toUTCString();

  // ── 1. ENTERPRISE NAMESPACES & REAL-TIME WEBSUB HOOKS ───────────────────────
  let rss = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0" 
       xmlns:atom="http://www.w3.org/2005/Atom" 
       xmlns:dc="http://purl.org/dc/elements/1.1/"
       xmlns:media="http://search.yahoo.com/mrss/"
       xmlns:sy="http://purl.org/rss/1.0/modules/syndication/"
       xmlns:content="http://purl.org/rss/1.0/modules/content/">
    <channel>
      <title><![CDATA[Citiviser | Verified Venues & Journal]]></title>
      <link>${baseUrl}</link>
      <description><![CDATA[India's premier marketplace for zero-commission banquet halls, resorts, and corporate event spaces. Get the latest venue listings and booking insights.]]></description>
      <language>en-IN</language>
      <copyright><![CDATA[© ${new Date().getFullYear()} Citiviser India. All rights reserved.]]></copyright>
      <managingEditor><![CDATA[citiviser@gmail.com (Citiviser Editorial)]]></managingEditor>
      <webmaster><![CDATA[citiviser@gmail.com (Citiviser Engineering)]]></webmaster>
      <pubDate>${now}</pubDate>
      <lastBuildDate>${now}</lastBuildDate>
      <category><![CDATA[Real Estate & Event Management]]></category>
      <generator>Citiviser Omni-Matrix Engine</generator>
      <docs>https://www.rssboard.org/rss-specification</docs>
      <ttl>60</ttl>
      
      <sy:updatePeriod>hourly</sy:updatePeriod>
      <sy:updateFrequency>1</sy:updateFrequency>
      
      <atom:link href="${baseUrl}/feed.xml" rel="self" type="application/rss+xml"/>
      <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/>
      
      <image>
        <url>${baseUrl}/logo.png</url>
        <title><![CDATA[Citiviser]]></title>
        <link>${baseUrl}</link>
      </image>`;

  try {
    // ── 2. OMNI-CHANNEL PARALLEL FETCH (Blogs + Venues) ───────────────────────
    const [blogsSnap, venuesSnap] = await Promise.all([
      adminDb.collection('blogs').where('status', '==', 'published').orderBy('publishedAt', 'desc').limit(20).get(),
      adminDb.collection('venues').where('status', '==', 'active').orderBy('createdAt', 'desc').limit(20).get()
    ]);

    // Using any[] here to safely aggregate heterogeneous documents before strict typing the XML output
    const feedItems: any[] = [];

    // Parse Blogs
    blogsSnap.forEach(doc => {
      const data = doc.data();
      const dateStr = data.publishedAt?.toDate ? data.publishedAt.toDate() : new Date(data.publishedAt || data.createdAt || Date.now());
      
      feedItems.push({
        type: 'blog',
        id: doc.id,
        title: data.seoTitle || data.title || 'Citiviser Journal Update',
        link: `${baseUrl}/blog/${data.slug || doc.id}`,
        date: dateStr,
        author: data.authorName || 'Citiviser Editorial',
        category: data.category || 'Event Planning',
        description: data.excerpt || data.title,
        image: data.coverImage
      });
    });

    // Parse Venues (Massive SEO hack for indexation)
    venuesSnap.forEach(doc => {
      const data = doc.data();
      const dateStr = data.createdAt?.toDate ? data.createdAt.toDate() : new Date(data.createdAt || Date.now());
      const city = data.city || 'India';
      const type = data.type || 'Event Venue';
      
      feedItems.push({
        type: 'venue',
        id: doc.id,
        title: `New Verified ${type} in ${city}: ${data.title}`,
        link: `${baseUrl}/venues/${data.slug || doc.id}`,
        date: dateStr,
        author: 'Citiviser Marketplaces',
        category: type,
        description: `Book ${data.title}, a verified ${type} in ${city} with zero commission directly on Citiviser. ${data.description?.substring(0, 150) || ''}...`,
        image: data.images?.[0] || data.coverImage || `${baseUrl}/logo.png`
      });
    });

    // ── 3. CHRONOLOGICAL SORT & XML INJECTION ─────────────────────────────────
    // Sort combined feed by date descending and slice the absolute top 30 freshest items
    feedItems.sort((a, b) => b.date.getTime() - a.date.getTime());
    const finalItems = feedItems.slice(0, 30);

    finalItems.forEach(item => {
      rss += `
      <item>
        <title><![CDATA[${item.title}]]></title>
        <link>${item.link}</link>
        <guid isPermaLink="true">${item.link}</guid>
        <pubDate>${item.date.toUTCString()}</pubDate>
        <dc:creator><![CDATA[${item.author}]]></dc:creator>
        <category><![CDATA[${item.category}]]></category>
        <description><![CDATA[${item.description}]]></description>
        ${item.image ? `
        <enclosure url="${item.image}" type="image/jpeg" length="0" />
        <media:content url="${item.image}" type="image/jpeg" medium="image">
          <media:title type="html"><![CDATA[${item.title}]]></media:title>
        </media:content>` : ''}
      </item>`;
    });

  } catch (error) {
    console.error("[feed.xml] RSS Omni-Channel Generation Error:", error);
    // Silent fail ensures the XML structure stays intact and doesn't return a 500 status to crawlers
  }

  // ── 4. CLOSURE & CACHE HEADERS ──────────────────────────────────────────────
  rss += `
    </channel>
  </rss>`;

  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      // Edge caching: caches for 1 hour (3600s), serves stale while revalidating in the background (86400s)
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400', 
    },
  });
}
