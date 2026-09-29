// lib/cover.ts — single cover-image resolver for blogs (and venues).
// Guarantees an absolute https URL on an allowlisted Next.js image host,
// so <Image> never receives null/relative/untrusted src (broken icons)
// and social cards always have an image.
const IMAGE_HOSTS = [
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
  "res.cloudinary.com",
  "images.unsplash.com",
  "www.gstatic.com",
  "gen.pollinations.ai",
];

export function isAllowedImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value) return false;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase();
  if (!IMAGE_HOSTS.some((d) => h === d || h.endsWith(`.${d}`))) return false;
  // Cloudinary demo assets (/samples/*, cld-sample*) are placeholders, never
  // real covers — kittens and bicycles shipped on venue guides (verified live
  // 2026-09-25: 15 distinct demo URLs across 24 cards). Reject everywhere.
  const path = u.pathname.toLowerCase();
  if (path.includes("/samples/") || path.includes("cld-sample")) return false;
  return true;
}

// Verified per-post covers: creatives made FOR a specific post (seen, not
// guessed). Add entries only for assets confirmed to match the article.
const KNOWN_COVERS: Record<string, string> = {
  "citiviser-png-transition-advisory":
    "https://res.cloudinary.com/dxkbnsc8e/image/upload/v1774363073/kclauf4urhzgpuwn717a.png",
};

const CATEGORY_DEFAULTS: Record<string, string> = {
  "Wedding Tips":
    "https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=1200&auto=format&fit=crop",
  "Corporate Events":
    "https://images.unsplash.com/photo-1511578314322-379afb476865?q=80&w=1200&auto=format&fit=crop",
  "Travel & Stays":
    "https://images.unsplash.com/photo-1566073771259-6a8506099945?q=80&w=1200&auto=format&fit=crop",
  "Venue Guide":
    "https://images.unsplash.com/photo-1464366400600-7168b8af9bc3?q=80&w=1200&auto=format&fit=crop",
  Default:
    "https://images.unsplash.com/photo-1511795409834-ef04bbd61622?q=80&w=1200&auto=format&fit=crop",
};

export function resolveCover(
  cover: unknown,
  category?: string | null,
  slug?: string | null
): string {
  if (slug && KNOWN_COVERS[slug]) return KNOWN_COVERS[slug];
  if (isAllowedImageUrl(cover)) return cover;
  return (
    (category && CATEGORY_DEFAULTS[category]) || CATEGORY_DEFAULTS.Default
  );
}
