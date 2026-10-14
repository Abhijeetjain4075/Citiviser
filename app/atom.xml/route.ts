import { NextResponse } from 'next/server';
import { getBaseUrl } from '@/lib/site';
import { listPublishedBlogs } from '@/db/repo/blogs';
import { listVenues } from '@/db/repo/venues';

export const dynamic = 'force-dynamic';

interface AtomItem {
  id: string;
  title: string;
  link: string;
  date: Date;
  author: string;
  category: string;
  summary: string;
}

function escapeXml(value: unknown): string {
  return String(value ?? '').replace(/[<>&'"]/g, (character) => {
    switch (character) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      case '"': return '&quot;';
      default: return character;
    }
  });
}

function parseSafeDate(value: unknown, fallback: Date): Date {
  if (!value) return fallback;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    const converted = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(converted.getTime()) ? fallback : converted;
  }
  const parsed = new Date(value as string | number | Date);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export async function GET() {
  const baseUrl = getBaseUrl().replace(/\/$/, '');
  const now = new Date();
  const items: AtomItem[] = [
    {
      id: baseUrl + '/',
      title: 'Citiviser | Discover Event Venues and Stays',
      link: baseUrl + '/',
      date: now,
      author: 'Citiviser Editorial',
      category: 'Platform',
      summary: 'Explore event venues and stays, request quotes, and coordinate directly with hosts.',
    },
    {
      id: baseUrl + '/venues',
      title: 'Explore Event Venues and Stays',
      link: baseUrl + '/venues',
      date: now,
      author: 'Citiviser Editorial',
      category: 'Directory',
      summary: 'Browse published listings and request a quote from a host.',
    },
    {
      id: baseUrl + '/blog',
      title: 'Citiviser Journal',
      link: baseUrl + '/blog',
      date: now,
      author: 'Citiviser Editorial',
      category: 'Journal',
      summary: 'Guides and articles about venues, stays, and event planning.',
    },
    {
      id: baseUrl + '/about',
      title: 'About Citiviser',
      link: baseUrl + '/about',
      date: now,
      author: 'Citiviser Editorial',
      category: 'Company',
      summary: 'Learn about Citiviser and its venue and stay discovery process.',
    },
    {
      id: 'https://citiviserinsights.wordpress.com/',
      title: 'Citiviser Insights',
      link: 'https://citiviserinsights.wordpress.com/',
      date: now,
      author: 'Citiviser Editorial',
      category: 'External Publication',
      summary: 'Practical insights for better venues, stays, and event planning.',
    },
    {
      id: 'https://citiviser-gems.webflow.io/',
      title: 'Citiviser Gems',
      link: 'https://citiviser-gems.webflow.io/',
      date: now,
      author: 'Citiviser Editorial',
      category: 'External Publication',
      summary: 'Curated venue and stay stories from Citiviser Gems.',
    },
  ];

  try {
    const [blogs, venues] = await Promise.all([
      listPublishedBlogs({ limit: 100 }),
      listVenues({ status: 'published', limit: 200 }),
    ]);

    blogs.forEach((blog: any) => {
      if (!blog?.slug) return;
      const link = baseUrl + '/blog/' + blog.slug;
      const date = parseSafeDate(blog.updatedAt || blog.publishedAt || blog.createdAt, now);
      items.push({
        id: link,
        title: blog.seoTitle || blog.title || 'Citiviser Journal Update',
        link,
        date,
        author: blog.authorName || 'Citiviser Editorial',
        category: blog.category || 'Event Planning',
        summary: blog.excerpt || blog.title || 'Read the latest from Citiviser Journal.',
      });
    });

    venues.forEach((venue: any) => {
      if (!venue?.slug) return;
      const link = baseUrl + '/venues/' + venue.slug;
      const city = venue.city || 'India';
      const type = venue.propertyType || venue.category || 'Event Venue';
      const name = venue.propertyName || 'Venue listing';
      items.push({
        id: link,
        title: 'Published listing: ' + name + ' — ' + type + ' in ' + city,
        link,
        date: parseSafeDate(venue.updatedAt || venue.createdAt, now),
        author: 'Citiviser',
        category: type,
        summary: ('Request a quote for ' + name + ', a ' + type + ' in ' + city + '. Confirm availability, details, and terms directly with the host. ' + (venue.description || '')).slice(0, 500),
      });
    });
  } catch (error) {
    console.error('[atom.xml] Feed generation error:', error);
  }

  items.sort((a, b) => b.date.getTime() - a.date.getTime());
  const finalItems = items.slice(0, 150);
  const latestDate = finalItems.reduce((latest, item) => item.date > latest ? item.date : latest, now);
  const selfUrl = baseUrl + '/atom.xml';

  const entries = finalItems.map((item) => {
    const updated = item.date.toISOString();
    return [
      '<entry>',
      '<title>' + escapeXml(item.title) + '</title>',
      '<id>' + escapeXml(item.id) + '</id>',
      '<link rel="alternate" type="text/html" href="' + escapeXml(item.link) + '"/>',
      '<published>' + updated + '</published>',
      '<updated>' + updated + '</updated>',
      '<author><name>' + escapeXml(item.author) + '</name></author>',
      '<category term="' + escapeXml(item.category) + '"/>',
      '<summary type="text">' + escapeXml(item.summary) + '</summary>',
      '</entry>',
    ].join('');
  }).join('\n');

  const xml = '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-IN">' +
    '<title>Citiviser | Event Venues and Stays</title>' +
    '<subtitle>Updates from Citiviser about event venues, stays, listings, and planning.</subtitle>' +
    '<id>' + escapeXml(baseUrl + '/') + '</id>' +
    '<link rel="self" type="application/atom+xml" href="' + escapeXml(selfUrl) + '"/>' +
    '<link rel="alternate" type="text/html" href="' + escapeXml(baseUrl + '/') + '"/>' +
    '<updated>' + latestDate.toISOString() + '</updated>' +
    '<author><name>Citiviser Editorial</name><uri>' + escapeXml(baseUrl + '/') + '</uri></author>' +
    '<generator uri="' + escapeXml(baseUrl) + '">Citiviser</generator>' +
    entries +
    '</feed>';

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
    },
  });
}
