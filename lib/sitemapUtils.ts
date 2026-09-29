export interface SitemapUrlEntry {
  url: string;
}

/** Normalize equivalent absolute sitemap URLs and keep only the first entry. */
export function dedupeSitemapEntries<T extends SitemapUrlEntry>(entries: T[]): T[] {
  const seen = new Map<string, T>();

  for (const entry of entries) {
    let normalizedUrl = entry.url;
    try {
      const parsed = new URL(entry.url);
      parsed.hash = "";
      parsed.searchParams.sort();
      if (parsed.pathname.length > 1) {
        parsed.pathname = parsed.pathname.replace(/\/+$/, "");
      }
      normalizedUrl = parsed.toString();
    } catch {
      // Keep malformed input unchanged; callers should separately validate
      // URL construction, and deduplication must not silently drop entries.
    }

    if (!seen.has(normalizedUrl)) {
      seen.set(normalizedUrl, { ...entry, url: normalizedUrl });
    }
  }

  return [...seen.values()];
}
