// lib/site.ts — single canonical base-URL source.
// Accepts any of the three historic env names (BASE/SITE/APP) to heal the
// split-brain where sitemap/feed used BASE_URL while venues/robots used SITE_URL
// and email used APP_URL. Set only one in Vercel; all three fall back to prod.
export function getBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://citiviser.vercel.app"
  );
}
