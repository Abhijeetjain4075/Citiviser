import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/site', () => ({ getBaseUrl: () => 'https://citiviser.vercel.app/' }));
vi.mock('@/db/repo/blogs', () => ({ listPublishedBlogs: vi.fn() }));
vi.mock('@/db/repo/venues', () => ({ listVenues: vi.fn() }));

import { listPublishedBlogs } from '@/db/repo/blogs';
import { listVenues } from '@/db/repo/venues';
import { GET } from './route';

describe('Atom feed', () => {
  afterEach(() => vi.clearAllMocks());

  it('includes Citiviser Insights and Citiviser Gems as stable, linked feed entries', async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([] as never);
    vi.mocked(listVenues).mockResolvedValue([] as never);

    const response = await GET();
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/atom+xml');
    expect(xml).toContain('<title>Citiviser Insights</title>');
    expect(xml).toContain('href="https://citiviserinsights.wordpress.com/"');
    expect(xml).toContain('<title>Citiviser Gems</title>');
    expect(xml).toContain('href="https://citiviser-gems.webflow.io/"');
    expect(xml).toContain('<link rel="self" type="application/atom+xml" href="https://citiviser.vercel.app/atom.xml"/>');
  });

  it('uses publication dates for published and updated dates separately and escapes XML text', async () => {
    vi.mocked(listPublishedBlogs).mockResolvedValue([{
      slug: 'venues-and-stays',
      title: 'Venues & <stays>',
      excerpt: 'A useful guide',
      publishedAt: '2026-01-02T00:00:00.000Z',
      updatedAt: '2026-02-03T00:00:00.000Z',
    }] as never);
    vi.mocked(listVenues).mockResolvedValue([] as never);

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
    vi.mocked(listVenues).mockResolvedValue([{
      slug: 'undated-venue',
      propertyName: 'Undated venue',
    }] as never);

    const response = await GET();
    const xml = await response.text();

    expect(xml).not.toContain('/blog/undated-post');
    expect(xml).not.toContain('/venues/undated-venue');
  });
});
