import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/site', () => ({ getBaseUrl: () => 'https://citiviser.vercel.app/' }));
vi.mock('@/db/repo/blogs', () => ({ listPublishedBlogs: vi.fn() }));
vi.mock('@/db/repo/venues', () => ({ listPublicVenues: vi.fn() }));

import { listPublishedBlogs } from '@/db/repo/blogs';
import { listPublicVenues } from '@/db/repo/venues';
import { GET } from './route';

describe('Atom feed', () => {
  afterEach(() => vi.clearAllMocks());

  it('publishes a stable Citiviser feed with canonical links and no cross-domain entries', async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([] as never);
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET();
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/atom+xml');
    expect(xml).toContain('<title>Citiviser | Event Venues and Stays</title>');
    expect(xml).toContain('<subtitle>Published venue and stay listings and Citiviser Journal updates.</subtitle>');
    expect(xml).toContain('<link rel="self" type="application/atom+xml" href="https://citiviser.vercel.app/atom.xml"/>');
    expect(xml).toContain('<link rel="alternate" type="text/html" href="https://citiviser.vercel.app/"/>');
    expect(xml).not.toContain('citiviserinsights.wordpress.com');
    expect(xml).not.toContain('citiviser-gems.webflow.io');
  });

  it('uses publication dates for published and updated dates separately and escapes XML text', async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([{
      slug: 'venues-and-stays',
      title: 'Venues & <stays>',
      excerpt: 'A useful guide',
      publishedAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-02-03T00:00:00.000Z',
    }] as never);
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET();
    const xml = await response.text();
    const entry = xml.slice(xml.indexOf('<entry>'), xml.indexOf('</entry>') + '</entry>'.length);

    expect(entry).toContain('Venues &amp; &lt;stays&gt;');
    expect(entry).toContain('<published>2026-01-02T00:00:00.000Z</published>');
    expect(entry).toContain('<updated>2026-02-03T00:00:00.000Z</updated>');
  });

  it('does not invent timestamps for records without valid dates', async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([{
      slug: 'undated-post',
      title: 'Undated',
    }] as never);
    vi.mocked(listPublicVenues).mockResolvedValue([{
      slug: 'undated-venue',
      propertyName: 'Undated venue',
    }] as never);

    const response = await GET();
    const xml = await response.text();

    expect(xml).not.toContain('/blog/undated-post');
    expect(xml).not.toContain('/venues/undated-venue');
  });
});
