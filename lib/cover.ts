// lib/cover.ts — single cover-image resolver for Journal articles.
// Keeps honest placeholders on-site, rejects Cloudinary demo assets and
// untrusted/HTTP URLs, and keeps cards, detail pages, feeds and metadata aligned.
import { isAllowedImageUrl as isAllowedImageUrlOnTrustedHost } from "./imageHosts";

export function isAllowedImageUrl(value: unknown): value is string {
  if (!isAllowedImageUrlOnTrustedHost(value)) return false;
  // Cloudinary demo assets (/samples/*, cld-sample*) are placeholders, never
  // real covers — kittens and bicycles shipped on venue guides (verified live
  // 2026-09-25: 15 distinct demo URLs across 24 cards). Reject everywhere.
  const path = new URL(value).pathname.toLowerCase();
  if (path.includes("/samples/") || path.includes("cld-sample")) return false;
  return true;
}

// Verified per-post covers: creatives made FOR a specific post (seen, not
// guessed). Add entries only for assets confirmed to match the article.
const KNOWN_COVERS: Record<string, string> = {
  "citiviser-png-transition-advisory":
    "https://res.cloudinary.com/dxkbnsc8e/image/upload/v1774363073/kclauf4urhzgpuwn717a.png",
};

export const JOURNAL_CATEGORIES = [
  "Venue Guide",
  "Wedding Tips",
  "Corporate Events",
  "Travel & Stays",
  "Host Guide",
  "Platform Updates",
  "City Spotlights",
] as const;

export type JournalCategory = (typeof JOURNAL_CATEGORIES)[number] | "Journal";

const CATEGORY_SLUGS: Record<JournalCategory, string> = {
  "Venue Guide": "venue-guide",
  "Wedding Tips": "wedding-tips",
  "Corporate Events": "corporate-events",
  "Travel & Stays": "travel-stays",
  "Host Guide": "host-guide",
  "Platform Updates": "platform-updates",
  "City Spotlights": "city-spotlights",
  Journal: "journal",
};

export const JOURNAL_PLACEHOLDER_VARIANTS = 4;

const CATEGORY_HINTS: Array<[JournalCategory, RegExp]> = [
  ["Wedding Tips", /\b(wedding|bride|groom|marriage|sangeet|mehndi|reception|haldi)\b/i],
  ["Corporate Events", /\b(corporate|office|conference|business|team[- ]building|conclave|summit|meeting)\b/i],
  ["Travel & Stays", /\b(travel|stay|destination|weekend|getaway|trip|homestay|itinerary|vacation)\b/i],
  ["Host Guide", /\b(host|owner|pricing|quote|listing tips|manage|dashboard)\b/i],
  ["City Spotlights", /\b(city|delhi|mumbai|noida|gurugram|gurgaon|jaipur|pune|bengaluru|bangalore|hyderabad|chennai|kolkata|india)\b/i],
  ["Platform Updates", /\b(platform|update|announcement|release|policy|feature|citiviser|advisory|transition)\b/i],
  ["Venue Guide", /\b(venue|banquet|hall|farmhouse|lawn|garden|rooftop|resort|hotel|property)\b/i],
];

/** Return a supported category, or neutral "Journal" when it cannot be inferred. */
export function resolveJournalCategory(
  category?: string | null,
  slug?: string | null,
  title?: string | null,
): JournalCategory {
  const exact = (category ?? "").trim();
  if ((JOURNAL_CATEGORIES as readonly string[]).includes(exact)) {
    return exact as JournalCategory;
  }
  const haystack = `${slug ?? ""} ${title ?? ""}`;
  for (const [name, pattern] of CATEGORY_HINTS) {
    if (pattern.test(haystack)) return name;
  }
  return "Journal";
}

function hashSlug(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic local editorial placeholder. Never a photo of a real property. */
export function journalPlaceholder(category: JournalCategory, key: string): string {
  const variant = hashSlug(key || category) % JOURNAL_PLACEHOLDER_VARIANTS;
  return `/journal/${CATEGORY_SLUGS[category]}-${variant}.png`;
}

export function resolveCover(
  cover: unknown,
  category?: string | null,
  slug?: string | null,
  title?: string | null,
): string {
  if (slug && KNOWN_COVERS[slug]) return KNOWN_COVERS[slug];
  if (isAllowedImageUrl(cover)) return cover;
  const resolvedCategory = resolveJournalCategory(category, slug, title);
  return journalPlaceholder(resolvedCategory, slug || title || category || "journal");
}
