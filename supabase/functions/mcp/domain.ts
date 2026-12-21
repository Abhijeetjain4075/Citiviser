export const CITIVISER_BASE_URL = "https://citiviser.vercel.app";

/**
 * Derive the OAuth issuer and RFC 8707 resource identifier from the active
 * Supabase project. This prevents preview/staging deployments from validating
 * production-issued tokens or advertising the production MCP resource.
 */
export function resolveSupabaseMcpEndpoints(
  supabaseUrl: string | null | undefined,
): { issuer: string; resourceUri: string } {
  if (typeof supabaseUrl !== "string" || !supabaseUrl.trim()) {
    throw new Error("SUPABASE_URL is required for the MCP resource server.");
  }

  let base: URL;
  try {
    base = new URL(supabaseUrl.trim());
  } catch {
    throw new Error("SUPABASE_URL must be an absolute URL.");
  }

  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
  // Supabase-hosted projects use one project-ref label under supabase.co.
  // Do not let a misconfigured SUPABASE_URL silently turn the resource server
  // into an issuer validator for an arbitrary HTTPS origin. Custom domains
  // require an explicit, separately reviewed allowlist design.
  const managedSupabaseHost = /^[a-z0-9-]+[.]supabase[.]co$/.test(
    base.hostname,
  );
  const secureProtocol = base.protocol === "https:" ||
    (localHost && base.protocol === "http:");

  if (
    !secureProtocol ||
    (!localHost && !managedSupabaseHost) ||
    base.username.length > 0 ||
    base.password.length > 0 ||
    (base.pathname !== "" && base.pathname !== "/") ||
    base.search.length > 0 ||
    base.hash.length > 0 ||
    (!localHost && base.port.length > 0)
  ) {
    throw new Error(
      "SUPABASE_URL must be an HTTPS project origin (HTTP is allowed only for local development).",
    );
  }

  return {
    issuer: `${base.origin}/auth/v1`,
    resourceUri: `${base.origin}/functions/v1/mcp`,
  };
}

export const ACTIVE_EVENT_BOOKING_STATUSES = [
  "slot_locked",
  "utr_submitted",
  "confirmed",
] as const;

/**
 * A lead's guest_uid references public.users.id. Resolve that identity only
 * when exactly one active canonical row maps this verified Auth subject.
 * The caller queries by supabase_uid with limit(2), including deleted rows,
 * so duplicate historical mappings fail closed.
 */
export function isCanonicalAuthProfile(
  value: unknown,
  authUserId: string,
): boolean {
  if (!authUserId || !Array.isArray(value) || value.length !== 1) return false;
  const row = value[0];
  if (!row || typeof row !== "object" || Array.isArray(row)) return false;
  const profile = row as Record<string, unknown>;
  // poka-yoke: a legacy UID/email collision must never resolve to another profile.
  return profile.id === authUserId &&
    profile.supabase_uid === authUserId &&
    profile.deleted_at === null;
}

/** A listing owner must be a canonical, active profile with all host trust flags. */
export function isVerifiedHostOwnerProfile(
  value: unknown,
  ownerUid: string,
): boolean {
  if (
    !ownerUid || !value || typeof value !== "object" || Array.isArray(value)
  ) return false;
  const profile = value as Record<string, unknown>;
  return profile.id === ownerUid &&
    profile.supabase_uid === ownerUid &&
    profile.deleted_at === null &&
    profile.role === "host" &&
    profile.is_host === true &&
    profile.email_verified === true;
}

/** An authenticated host actor must have one canonical, active verified profile. */
export function isVerifiedHostProfile(
  value: unknown,
  authUserId: string,
): boolean {
  if (!isCanonicalAuthProfile(value, authUserId)) return false;
  return isVerifiedHostOwnerProfile(
    (value as unknown[])[0],
    authUserId,
  );
}

/** Parse a bounded INR amount stored in legacy text columns; reject locale and exponent forms. */
export function parseMcpAmount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  const raw = String(value).trim();
  if (!/^(?:0|[1-9][0-9]{0,7})(?:\.[0-9]{1,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return null;
  }
  return Math.round(amount * 100) / 100;
}

/** Sanitize host-supplied/user-supplied display text before putting it in MCP output. */
function isUnsafeMcpTextCodePoint(codePoint: number): boolean {
  return codePoint <= 0x1f ||
    (codePoint >= 0x7f && codePoint <= 0x9f) ||
    (codePoint >= 0x202a && codePoint <= 0x202e) ||
    (codePoint >= 0x2066 && codePoint <= 0x2069);
}

export function safeMcpText(value: unknown, maxLength = 200): string {
  if (
    typeof value !== "string" || !Number.isInteger(maxLength) || maxLength < 1
  ) return "";
  return Array.from(value)
    .filter((character) =>
      !isUnsafeMcpTextCodePoint(character.codePointAt(0) ?? 0)
    )
    .join("")
    .trim()
    .slice(0, maxLength);
}

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) =>
    isUnsafeMcpTextCodePoint(character.codePointAt(0) ?? 0)
  );
}

export function hasOAuthClientIdClaim(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const clientId = (value as Record<string, unknown>).client_id;
  return typeof clientId === "string" &&
    clientId.length > 0 &&
    clientId.length <= 2048 &&
    clientId === clientId.trim() &&
    !hasControlCharacters(clientId);
}

/** Fail closed on missing, malformed or empty OAuth client allowlists. */
export function parseOAuthClientIdAllowlist(
  raw: string | undefined,
): ReadonlySet<string> {
  if (!raw?.trim()) return new Set<string>();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 100) {
      return new Set<string>();
    }
    if (
      !parsed.every((item) =>
        typeof item === "string" &&
        item.length > 0 &&
        item.length <= 2048 &&
        item === item.trim() &&
        !hasControlCharacters(item)
      )
    ) {
      return new Set<string>();
    }
    return new Set<string>(parsed);
  } catch {
    return new Set<string>();
  }
}

export function isAllowedOAuthClientId(
  claims: unknown,
  allowedClientIds: ReadonlySet<string>,
): boolean {
  if (!hasOAuthClientIdClaim(claims)) return false;
  const clientId = (claims as Record<string, unknown>).client_id as string;
  return allowedClientIds.size > 0 && allowedClientIds.has(clientId);
}

/** Require one exact MCP resource audience; generic or multi-aud tokens fail. */
export function hasExactMcpResourceAudience(
  claims: unknown,
  expectedResource: string,
): boolean {
  if (
    !expectedResource ||
    !claims ||
    typeof claims !== "object" ||
    Array.isArray(claims)
  ) return false;
  const audience = (claims as Record<string, unknown>).aud;
  if (typeof audience === "string") return audience === expectedResource;
  return Array.isArray(audience) &&
    audience.length === 1 &&
    audience[0] === expectedResource;
}

const PUBLIC_PRICE_UNIT_LABELS: Readonly<Record<string, string>> = {
  day: "day",
  per_day: "day",
  night: "night",
  per_night: "night",
  event: "event",
  per_event: "event",
  hour: "hour",
  per_hour: "hour",
};

export function normalizePublicPriceUnit(
  value: unknown,
): string | null {
  if (typeof value !== "string") return null;
  return PUBLIC_PRICE_UNIT_LABELS[value.trim().toLowerCase()] ?? null;
}

/**
 * The MCP projection of the canonical public predicate. The database query
 * already filters status, verification, owner and deletion; this adds the
 * listing-type fact so MCP cannot expose a listing the website suppresses.
 *
 * Price and unit are not eligibility facts: Citiviser is quote-led, so a
 * listing with an unknown rate stays discoverable and reports priceINR null.
 * Price filters use isWithinMaxPriceINR and exclude an unknown price.
 */
export function isPublicVenueRowEligible(row: PublicVenueRow): boolean {
  return row.listing_type === "Venue" || row.listing_type === "Stay";
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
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

export type OwnInquiryRow = {
  id: string;
  venue_id: string;
  event_date: string;
  guest_count: number;
  event_type: string;
  status: string;
  host_quote_amount: string | null;
  expires_at: string | null;
  created_at: string;
};

export type McpInquiry = {
  id: string;
  venueId: string;
  eventDate: string;
  guestCount: number;
  eventType: string;
  status: string;
  quoteAmountINR: number | null;
  expiresAt: string | null;
  createdAt: string;
};

/**
 * The database query must already be filtered by the verified canonical guest
 * UID. This second projection is an allowlist: extra DB columns can never leak
 * through MCP even if a future query becomes broader.
 */
export function toMcpInquiries(rows: readonly OwnInquiryRow[]): {
  inquiries: McpInquiry[];
} {
  return {
    inquiries: rows.map((row) => {
      const quote = row.host_quote_amount === null
        ? null
        : Number(row.host_quote_amount);
      return {
        id: safeText(row.id, 120),
        venueId: safeText(row.venue_id, 120),
        eventDate: safeText(row.event_date, 10),
        guestCount: Number.isInteger(row.guest_count) && row.guest_count > 0
          ? row.guest_count
          : 0,
        eventType: safeText(row.event_type, 60),
        status: safeText(row.status, 40),
        quoteAmountINR: quote !== null && Number.isFinite(quote) && quote > 0
          ? quote
          : null,
        expiresAt: row.expires_at === null
          ? null
          : safeText(row.expires_at, 64) || null,
        createdAt: safeText(row.created_at, 64),
      };
    }),
  };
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
    // Unknown or unsupported units stay null; never infer "per day".
    priceUnit: normalizePublicPriceUnit(row.price_unit),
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
