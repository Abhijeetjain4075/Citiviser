import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';

export const dynamic = 'force-dynamic';

// ── 1. TYPE DEFINITIONS & UTILITIES ───────────────────────────────────────────

interface FeedItem {
  type: 'blog' | 'venue';
  id: string;
  title: string;
  link: string;
  date: Date;
  author: string;
  category: string;
  description: string;
  image: string;
}

// 🌟 URL Escaper: Strictly for XML Attributes (href, url, guid)
function escapeXmlAttribute(unsafeStr: string): string {
  if (!unsafeStr) return '';
  return unsafeStr.replace(/[<>&'"]/g, function (c) {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '\'': return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

// 🌟 Robust Date Parser: Handles Firebase Timestamps, strings, or missing dates
function parseSafeDate(val: any): Date {
  if (!val) return new Date();
  if (typeof val.toDate === 'function') return val.toDate(); // Firebase Timestamp
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date() : d; // Fallback to current time if corrupted
}

// ── 2. THE XML GENERATION ENGINE ──────────────────────────────────────────────

export async function GET() {
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://citiviser.vercel.app';
  const now = new Date().toUTCString();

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
    // ── 3. BYPASS FIREBASE INDEXING ERRORS ────────────────────────────────────
    // We intentionally omit 'orderBy' here to prevent the Composite Index crash.
    // We grab the latest active documents and sort them in JavaScript memory.
    const [blogsSnap, venuesSnap] = await Promise.all([
      adminDb.collection('blogs').where('status', '==', 'published').limit(50).get(),
      adminDb.collection('venues').where('status', '==', 'active').limit(50).get()
    ]);

    const feedItems: FeedItem[] = [];

    // Extract Blogs
    blogsSnap.forEach(doc => {
      const data = doc.data();
      feedItems.push({
        type: 'blog',
        id: doc.id,
        title: data.seoTitle || data.title || 'Citiviser Journal Update',
        link: `${baseUrl}/blog/${data.slug || doc.id}`,
        date: parseSafeDate(data.publishedAt || data.createdAt),
        author: data.authorName || 'Citiviser Editorial',
        category: data.category || 'Event Planning',
        description: data.excerpt || data.title || '',
        image: data.coverImage || ''
      });
    });

    // Extract Venues
    venuesSnap.forEach(doc => {
      const data = doc.data();
      const city = data.city || 'India';
      const type = data.type || 'Event Venue';
      
      feedItems.push({
        type: 'venue',
        id: doc.id,
        title: `New Verified ${type} in ${city}: ${data.propertyName || data.title || 'Exclusive Venue'}`,
        link: `${baseUrl}/venue/${data.slug || doc.id}`,
        date: parseSafeDate(data.createdAt),
        author: 'Citiviser Marketplaces',
        category: type,
        description: `Book ${data.propertyName || data.title}, a verified ${type} in ${city} with zero commission directly on Citiviser. ${data.description?.substring(0, 150) || ''}...`,
        image: data.images?.[0] || data.coverImage || `${baseUrl}/logo.png`
      });
    });

    // ── 4. JAVASCRIPT MEMORY SORTING & INJECTION ──────────────────────────────
    // Sort combined feed by Date (Descending - newest first)
    feedItems.sort((a, b) => b.date.getTime() - a.date.getTime());
    
    // Take the absolute top 30 freshest items to keep the XML payload lightweight and fast
    const finalItems = feedItems.slice(0, 30);

    finalItems.forEach(item => {
      // Clean URLs for XML Attributes to prevent "EntityRef" crashes
      const cleanLink = escapeXmlAttribute(item.link);
      const cleanImage = item.image ? escapeXmlAttribute(item.image) : '';

      rss += `
      <item>
        <title><![CDATA[${item.title}]]></title>
        <link>${cleanLink}</link>
        <guid isPermaLink="true">${cleanLink}</guid>
        <pubDate>${item.date.toUTCString()}</pubDate>
        <dc:creator><![CDATA[${item.author}]]></dc:creator>
        <category><![CDATA[${item.category}]]></category>
        <description><![CDATA[${item.description}]]></description>
        ${cleanImage ? `
        <enclosure url="${cleanImage}" type="image/jpeg" length="0" />
        <media:content url="${cleanImage}" type="image/jpeg" medium="image">
          <media:title type="html"><![CDATA[${item.title}]]></media:title>
        </media:content>` : ''}
      </item>`;
    });

  } catch (error) {
    console.error("[feed.xml] RSS Omni-Channel Generation Error:", error);
  }

  // ── 5. CLOSURE & CACHE HEADERS ──────────────────────────────────────────────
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
