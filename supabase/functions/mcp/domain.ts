export const CITIVISER_BASE_URL = "https://citiviser.vercel.app";

export const ACTIVE_EVENT_BOOKING_STATUSES = [
  "slot_locked",
  "utr_submitted",
  "confirmed",
] as const;

export function hasOAuthClientIdClaim(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const clientId = (value as Record<string, unknown>).client_id;
  return typeof clientId === "string" &&
    clientId.trim().length > 0 &&
    clientId.length <= 255;
}

export function isWithinMaxPriceINR(
  value: string | number | null,
  maxPriceINR: number,
): boolean {
  if (!Number.isFinite(maxPriceINR) || maxPriceINR <= 0 || value === null) {
    return false;
  }
  const price = Number(value);
  return Number.isFinite(price) && price > 0 && price <= maxPriceINR;
}

export type PublicVenueRow = {
  id: string;
  slug: string;
  property_name: string;
  property_type: string;
  listing_type: string | null;
  city: string | null;
  state: string | null;
  price: string | number | null;
  price_unit: string | null;
  min_guest_capacity: number | null;
  max_guest_capacity: number | null;
  cover_image: string | null;
  images: string[] | null;
  amenities: string[] | null;
  description: string | null;
  short_desc: string | null;
  cancellation_policy: string | null;
  owner_uid: string | null;
};

export type PublicVenue = {
  id: string;
  slug: string;
  name: string;
  category: string;
  listingType: "Venue" | "Stay" | "Unknown";
  city: string | null;
  state: string | null;
  priceINR: number | null;
  priceUnit: string | null;
  minGuestCapacity: number | null;
  maxGuestCapacity: number | null;
  coverImage: string | null;
  images: string[];
  amenities: string[];
  description: string;
  shortDescription: string;
  cancellationPolicy: string | null;
  url: string;
};

function safeText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  // poka-yoke: remove control characters without using a permissive regex.
  const withoutControls = Array.from(value).filter((character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return !(codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f));
  }).join("");
  return withoutControls.trim().slice(0, maxLength);
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" || !url.hostname || url.username || url.password
    ) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function toPublicVenue(row: PublicVenueRow): PublicVenue {
  const slug = safeText(row.slug, 160);
  const price = Number(row.price);
  const listingType =
    row.listing_type === "Venue" || row.listing_type === "Stay"
      ? row.listing_type
      : "Unknown";

  return {
    id: safeText(row.id, 120),
    slug,
    name: safeText(row.property_name, 140),
    category: safeText(row.property_type, 60),
    listingType,
    city: safeText(row.city, 80) || null,
    state: safeText(row.state, 80) || null,
    priceINR: Number.isFinite(price) && price > 0 ? price : null,
    priceUnit: safeText(row.price_unit, 30) || null,
    minGuestCapacity: Number.isInteger(row.min_guest_capacity) &&
        (row.min_guest_capacity ?? 0) >= 0
      ? row.min_guest_capacity
      : null,
    maxGuestCapacity: Number.isInteger(row.max_guest_capacity) &&
        (row.max_guest_capacity ?? 0) > 0
      ? row.max_guest_capacity
      : null,
    coverImage: safeHttpsUrl(row.cover_image),
    images: (row.images ?? []).map(safeHttpsUrl).filter((url): url is string =>
      url !== null
    ).slice(0, 8),
    amenities: (row.amenities ?? []).map((v) => safeText(v, 60)).filter(Boolean)
      .slice(0, 30),
    description: safeText(row.description, 1800),
    shortDescription: safeText(row.short_desc, 400),
    cancellationPolicy: safeText(row.cancellation_policy, 40) || null,
    url: slug
      ? `${CITIVISER_BASE_URL}/venues/${encodeURIComponent(slug)}`
      : CITIVISER_BASE_URL,
  };
}

export type PublicVenueSearchResult = Pick<
  PublicVenue,
  | "id"
  | "name"
  | "category"
  | "listingType"
  | "city"
  | "priceINR"
  | "priceUnit"
  | "url"
>;

export function toPublicVenueSearchResult(
  venue: PublicVenue,
): PublicVenueSearchResult {
  return {
    id: venue.id,
    name: venue.name,
    category: venue.category,
    listingType: venue.listingType,
    city: venue.city,
    priceINR: venue.priceINR,
    // Price units are host-supplied listing data. Preserve null; never infer
    // per-event, per-night, or another unit from the listing type.
    priceUnit: venue.priceUnit,
    url: venue.url,
  };
}

export function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

export function todayInKolkata(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

export function isFutureOrTodayInKolkata(
  value: string,
  now = new Date(),
): boolean {
  return isValidDateOnly(value) && value >= todayInKolkata(now);
}

export function matchesGuestCapacity(
  venue: Pick<PublicVenueRow, "min_guest_capacity" | "max_guest_capacity">,
  guestCount: number,
): boolean {
  const min = venue.min_guest_capacity ?? 1;
  const max = venue.max_guest_capacity;
  return guestCount >= min && (max === null || guestCount <= max);
}
