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
  return IMAGE_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
}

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
  category?: string | null
): string {
  if (isAllowedImageUrl(cover)) return cover;
  return (
    (category && CATEGORY_DEFAULTS[category]) || CATEGORY_DEFAULTS.Default
  );
}
