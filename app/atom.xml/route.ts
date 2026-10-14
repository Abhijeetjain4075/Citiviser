import { NextResponse } from 'next/server';
import { getBaseUrl } from '@/lib/site';
import { listPublishedBlogs } from '@/db/repo/blogs';
import { listVenues } from '@/db/repo/venues';

export const dynamic = 'force-dynamic';

interface AtomItem {
  id: string;
  title: string;
  link: string;
  publishedAt?: Date;
  updatedAt: Date;
  author: string;
  category: string;
  summary: string;
}

// Stable metadata timestamp: directory links are not newly published on every request.
const FEED_METADATA_DATE = new Date('2026-10-14T00:00:00.000Z');
const ATOM_NAMESPACE = 'http://www.w3.org/2005/Atom';

function escapeXml(value: unknown): string {
  // XML 1.0 forbids most C0 control characters, even when escaped as text.
  return String(value ?? '')
    .replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[<>&'"]/g, (character) => {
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

function parseSafeDate(value: unknown): Date | undefined {
  if (value == null || value === '') return undefined;

  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    const converted = (value as { toDate: () => Date }).toDate();
    return converted instanceof Date && !Number.isNaN(converted.getTime()) ? converted : undefined;
  }

  const parsed = value instanceof Date ? value : new Date(value as string | number);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function toEntryXml(item: AtomItem): string {
  const updated = item.updatedAt.toISOString();
  const published = item.publishedAt
    ? '<published>' + item.publishedAt.toISOString() + '</published>'
    : '';

  return [
    '<entry>',
    '<title>' + escapeXml(item.title) + '</title>',
    '<id>' + escapeXml(item.id) + '</id>',
    '<link rel="alternate" type="text/html" href="' + escapeXml(item.link) + '"/>',
    published,
    '<updated>' + updated + '</updated>',
    '<author><name>' + escapeXml(item.author) + '</name></author>',
    '<category term="' + escapeXml(item.category) + '"/>',
    '<summary type="text">' + escapeXml(item.summary) + '</summary>',
    '</entry>',
  ].join('');
}

export async function GET() {
  const baseUrl = getBaseUrl().replace(/\/$/, '');
  const items: AtomItem[] = [
    {
      id: 'https://citiviserinsights.wordpress.com/',
      title: 'Citiviser Insights',
      link: 'https://citiviserinsights.wordpress.com/',
      updatedAt: FEED_METADATA_DATE,
      author: 'Citiviser Editorial',
      category: 'External Publication',
      summary: 'Practical insights for better venues, stays, and event planning. Read the latest articles on Citiviser Insights.',
    },
    {
      id: 'https://citiviser-gems.webflow.io/',
      title: 'Citiviser Gems',
      link: 'https://citiviser-gems.webflow.io/',
      updatedAt: FEED_METADATA_DATE,
      author: 'Citiviser Editorial',
      category: 'External Publication',
      summary: 'Curated venue and stay stories from Citiviser Gems. Explore noteworthy places and inspiration.',
    },
  ];

  try {
    const [blogs, venues] = await Promise.all([
      listPublishedBlogs({ limit: 100 }),
      listVenues({ status: 'published', limit: 200 }),
    ]);

    blogs.forEach((blog: any) => {
      if (typeof blog?.slug !== 'string' || !blog.slug.trim()) return;

      const publishedAt = parseSafeDate(blog.publishedAt) || parseSafeDate(blog.createdAt);
      const updatedAt = parseSafeDate(blog.updatedAt) || publishedAt;
      // Don't invent a publication/update date when the database has no usable timestamp.
      if (!updatedAt) return;

      const link = baseUrl + '/blog/' + blog.slug;
      items.push({
        id: link,
        title: blog.seoTitle || blog.title || 'Citiviser Journal Update',
        link,
        publishedAt,
        updatedAt,
        author: blog.authorName || 'Citiviser Editorial',
        category: blog.category || 'Event Planning',
        summary: blog.excerpt || blog.title || 'Read the latest from Citiviser Journal.',
      });
    });

    venues.forEach((venue: any) => {
      if (typeof venue?.slug !== 'string' || !venue.slug.trim()) return;

      const publishedAt = parseSafeDate(venue.createdAt);
      const updatedAt = parseSafeDate(venue.updatedAt) || publishedAt;
      if (!updatedAt) return;

      const link = baseUrl + '/venues/' + venue.slug;
      const city = venue.city || 'India';
      const type = venue.propertyType || venue.category || 'Event Venue';
      const name = venue.propertyName || 'Venue listing';
      items.push({
        id: link,
        title: 'Published listing: ' + name + ' — ' + type + ' in ' + city,
        link,
        publishedAt,
        updatedAt,
        author: 'Citiviser',
        category: type,
        summary: ('Request a quote for ' + name + ', a ' + type + ' in ' + city + '. Confirm availability, details, and terms directly with the host. ' + (venue.description || '')).slice(0, 500),
      });
    });
  } catch (error) {
    // Return the curated publication links rather than a broken feed, while making
    // the database failure observable to deployment logs and monitoring.
    console.error('[atom.xml] Feed generation error:', error);
  }

  items.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  const finalItems = items.slice(0, 150);
  const latestDate = finalItems.reduce(
    (latest, item) => item.updatedAt > latest ? item.updatedAt : latest,
    FEED_METADATA_DATE,
  );
  const selfUrl = baseUrl + '/atom.xml';

  const xml = '<?xml version="1.0" encoding="utf-8"?>\n' +
    '<feed xmlns="' + ATOM_NAMESPACE + '" xml:lang="en-IN">' +
    '<title>Citiviser | Event Venues and Stays</title>' +
    '<subtitle>Published venue and stay listings, Citiviser Journal updates, and links to Citiviser Insights and Citiviser Gems.</subtitle>' +
    '<id>' + escapeXml(selfUrl) + '</id>' +
    '<link rel="self" type="application/atom+xml" href="' + escapeXml(selfUrl) + '"/>' +
    '<link rel="alternate" type="text/html" href="' + escapeXml(baseUrl + '/') + '"/>' +
    '<updated>' + latestDate.toISOString() + '</updated>' +
    '<author><name>Citiviser Editorial</name><uri>' + escapeXml(baseUrl + '/') + '</uri></author>' +
    '<generator uri="' + escapeXml(baseUrl) + '">Citiviser</generator>' +
    finalItems.map(toEntryXml).join('\n') +
    '</feed>';

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/atom+xml; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=86400',
    },
  });
}
