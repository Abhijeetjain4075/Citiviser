import { NextResponse } from 'next/server';
import { getBaseUrl } from "@/lib/site";
import { listPublishedBlogs } from '@/db/repo/blogs';
import { listPublicVenues } from '@/db/repo/venues';
import { resolveCover } from '@/lib/cover';

// ISR: the feed is polled by feed readers and crawlers, not by people, so the
// traffic scales with machine attention. One build per 10 minutes serves every
// poller; a publish revalidates it immediately. `force-dynamic` made every poll
// run two database reads.
export const revalidate = 600;

// ── 1. CORE TYPES & OMEGA SANITIZERS ──────────────────────────────────────────

interface FeedItem {
  id: string;
  title: string;
  link: string;
  date: Date;
  author: string;
  category: string;
  description: string;
  image: string;
}

// 🛡️ XML Attribute Escaper
function escapeXmlAttribute(unsafeStr: string): string {
  if (!unsafeStr) return '';
  return unsafeStr.replace(/[<>&'"]/g, (c) => {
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

// 🛡️ CDATA Crash Preventer
function safeCdata(str: string): string {
  if (!str) return '';
  // Replaces malicious or accidental CDATA closing tags inside user content
  return `<![CDATA[${str.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

// 🛡️ Robust Date Parser
function parseSafeDate(val: unknown, fallbackDate = new Date()): Date {
  if (!val) return fallbackDate;
  const d = val instanceof Date ? val : new Date(String(val));
  return isNaN(d.getTime()) ? fallbackDate : d;
}

// ── 2. THE OMNI-MATRIX XML GENERATOR ──────────────────────────────────────────

export async function GET() {
  const baseUrl = getBaseUrl();
  const now = new Date();

  // 1. Initialize the Base RSS 2.0 Envelope
  let rss = `<?xml version="1.0" encoding="UTF-8" ?>
  <rss version="2.0" 
       xmlns:atom="http://www.w3.org/2005/Atom" 
       xmlns:dc="http://purl.org/dc/elements/1.1/"
       xmlns:media="http://search.yahoo.com/mrss/"
       xmlns:sy="http://purl.org/rss/1.0/modules/syndication/"
       xmlns:content="http://purl.org/rss/1.0/modules/content/">
    <channel>
      <title>${safeCdata("Citiviser | Venue & Stay Listings and Journal")}</title>
      <link>${baseUrl}</link>
      <description>${safeCdata("Browse published host listings for stays and event venues, request a quote, and confirm details directly with the host.")}</description>
      <language>en-IN</language>
      <copyright>${safeCdata(`© ${now.getFullYear()} Citiviser. All rights reserved.`)}</copyright>
      <managingEditor>${safeCdata("citiviser@gmail.com (Citiviser Editorial)")}</managingEditor>
      <webmaster>${safeCdata("citiviser@gmail.com (Citiviser Engineering)")}</webmaster>
      <pubDate>${now.toUTCString()}</pubDate>
      <lastBuildDate>${now.toUTCString()}</lastBuildDate>
      <category>${safeCdata("Real Estate & Event Management")}</category>
      <generator>Citiviser website</generator>
      <docs>https://www.rssboard.org/rss-specification</docs>
      <ttl>60</ttl>
      <sy:updatePeriod>hourly</sy:updatePeriod>
      <sy:updateFrequency>1</sy:updateFrequency>
      <atom:link href="${baseUrl}/feed.xml" rel="self" type="application/rss+xml"/>
      <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub"/>
      <image>
        <url>${baseUrl}/logo.png</url>
        <title>${safeCdata("Citiviser")}</title>
        <link>${baseUrl}</link>
      </image>`;

  try {
    const feedItems: FeedItem[] = [];

    // ── 3. PARALLEL OMNI-FETCH (Bypasses Composite Index Crashes) ─────────────
    // Fetch Blogs, Venues (Active + Unclaimed Scraped), and System Settings
    const [blogsSnap, venuesSnap] = await Promise.all([
      listPublishedBlogs({ limit: 100 }),
      // Canonical public inventory only: unclaimed, unverified and incomplete
      // records must not ship as feed items.
      listPublicVenues({ limit: 100 }),
    ]);

    // ── 4. INJECT STATIC FOUNDATION PAGES ─────────────────────────────────────
    // We hardcode the architectural core of the site so Google never loses them.
    const platformLaunchDate = now;
    const policiesUpdatedDate = now;

    const staticPages = [
      { id: 'home', title: "Citiviser | Discover Event Venues", link: baseUrl, desc: "Explore host-supplied listings, request a quote, and coordinate directly with hosts.", cat: "Marketplace", date: now },
      { id: 'about', title: "About Citiviser", link: `${baseUrl}/about`, desc: "Learn about Citiviser's venue and stay discovery and quote-request process.", cat: "Company", date: platformLaunchDate },
      { id: 'venues-index', title: "Explore Published Venue Listings", link: `${baseUrl}/venues`, desc: "Browse currently published event-space listings and request a quote from a host.", cat: "Directory", date: now },
      { id: 'blog-index', title: "Citiviser Event Journal", link: `${baseUrl}/blog`, desc: "Venue, stay, and event-planning articles submitted to or published by Citiviser.", cat: "Journal", date: now },
      { id: 'citiviser-insights', title: "Citiviser Insights", link: "https://citiviserinsights.wordpress.com/", desc: "Practical insights for better venues, stays, and event planning.", cat: "External Publication", date: now },
      { id: 'citiviser-gems', title: "Citiviser Gems", link: "https://citiviser-gems.webflow.io/", desc: "Discover the exceptional: curated venue and stay stories from Citiviser Gems.", cat: "External Publication", date: now },
      { id: 'terms', title: "Terms & Conditions", link: `${baseUrl}/terms`, desc: "Official terms of service for Guests and Hosts using the Citiviser platform.", cat: "Legal", date: policiesUpdatedDate },
      { id: 'privacy', title: "Privacy Policy", link: `${baseUrl}/privacy`, desc: "How Citiviser collects and uses information for accounts, listings, and bookings.", cat: "Legal", date: policiesUpdatedDate },
    ];

    staticPages.forEach((page) => {
      feedItems.push({
        id: page.id, title: page.title, link: page.link, date: page.date,
        author: "Citiviser", category: page.cat, description: page.desc, image: `${baseUrl}/logo.png`
      });
    });

    // ── 5. INJECT DYNAMIC BLOGS ───────────────────────────────────────────────
    // POSTGRES ROWS — `doc.data()` was a leftover Firestore call that threw
    // and silently emptied the feed (0 entries live).
    // Verified green 2026-09-25: blog detail pages render (sanitizer fixed).
    blogsSnap.forEach((b) => {
      if (!b?.slug) return;
      feedItems.push({
        id: b.id,
        title: b.seoTitle || b.title || 'Citiviser Journal Update',
        link: `${baseUrl}/blog/${b.slug}`,
        date: parseSafeDate(b.publishedAt || b.createdAt),
        author: b.authorName || 'Citiviser Editorial',
        category: b.category || 'Event Planning',
        description: b.excerpt || b.title || '',
        image: (() => {
          const cover = resolveCover(b.coverImage, b.category, b.slug, b.title);
          return cover.startsWith("/") ? `${baseUrl}${cover}` : cover;
        })()
      });
    });

    // ── 6. INJECT DYNAMIC VENUES (Active & Scraped) ───────────────────────────
    venuesSnap.forEach((v) => {
      if (!v?.slug) return;
      const city = v.city || 'India';
      const type = v.propertyType || 'Event Venue';
      const statusStr = "Published listing";

      feedItems.push({
        id: v.id,
        title: `${statusStr} ${type} in ${city}: ${v.propertyName || 'Venue listing'}`,
        link: `${baseUrl}/venues/${v.slug}`,
        date: parseSafeDate(v.createdAt),
        author: 'Citiviser',
        category: type,
        description: `Request a quote for ${v.propertyName || 'this listing'}, a ${type} in ${city}. Confirm details, availability, and terms with the host. ${(v.shortDesc || '').substring(0, 150)}...`,
        image: v.images?.[0] || v.coverImage || `${baseUrl}/logo.png`
      });
    });

    // ── 7. JAVASCRIPT MEMORY SORTING & XML INJECTION ──────────────────────────
    // Sort all items by Date (Descending - newest first)
    feedItems.sort((a, b) => b.date.getTime() - a.date.getTime());
    
    // We cap at 150 items. This allows maximum indexation without bloating the XML payload past Google's limits.
    const finalItems = feedItems.slice(0, 150);

    finalItems.forEach((item) => {
      const cleanLink = escapeXmlAttribute(item.link);
      const cleanImage = escapeXmlAttribute(item.image);

      rss += `
      <item>
        <title>${safeCdata(item.title)}</title>
        <link>${cleanLink}</link>
        <guid isPermaLink="true">${cleanLink}</guid>
        <pubDate>${item.date.toUTCString()}</pubDate>
        <dc:creator>${safeCdata(item.author)}</dc:creator>
        <category>${safeCdata(item.category)}</category>
        <description>${safeCdata(item.description)}</description>
        ${cleanImage ? `
        <enclosure url="${cleanImage}" type="image/jpeg" length="0" />
        <media:content url="${cleanImage}" type="image/jpeg" medium="image">
          <media:title type="html">${safeCdata(item.title)}</media:title>
        </media:content>` : ''}
      </item>`;
    });

  } catch (error: unknown) {
    console.error("[feed.xml] Critical Omni-Channel Generation Error:", error);
    // Silent fail protection: Ensures the feed doesn't completely 500 error if Firebase blips
  }

  // ── 8. CLOSURE & PERFORMANCE CACHE HEADERS ────────────────────────────────
  rss += `
    </channel>
  </rss>`;

  return new NextResponse(rss, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      // EDGE CACHING: Caches the heavy DB query at the CDN level for 30 minutes, 
      // but revalidates in the background so users/bots never wait for the load.
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400', 
    },
  });
        }
