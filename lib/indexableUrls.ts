const PUBLIC_STATIC_PATHS = [
  "/",
  "/venues",
  "/blog",
  "/host",
  "/about",
  "/contact",
  "/help-center",
  "/announcements",
  "/terms",
  "/privacy",
] as const;

/**
 * Only known public routes are submitted to search-engine discovery.
 * Authenticated host dashboards, booking views and account surfaces must not
 * be added here; their presence in a crawler index is a privacy/discovery bug.
 */
export function getPublicIndexableUrls(baseUrl: string): string[] {
  const parsed = new URL(baseUrl);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Indexing origin must use HTTP or HTTPS.");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Indexing origin must not contain credentials, query or hash.");
  }
  const origin = parsed.origin;
  return PUBLIC_STATIC_PATHS.map((path) => new URL(path, origin).toString());
}
