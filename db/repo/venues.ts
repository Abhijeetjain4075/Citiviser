// db/repo/venues.ts — Venues data access
import { and, desc, eq, inArray, isNull, or, sql, type InferSelectModel } from "drizzle-orm";
import { getDb } from "../client";
import { venues, venueReviews, users } from "../schema";
import { generateId } from "@/lib/id";
import slugify from "slugify";

export interface VenueListFilter {
  city?:         string;
  propertyType?: string;
  ownerUid?:     string;
  status?:       "published" | "pending" | "rejected" | "inactive";
  featuredOnly?: boolean;
  limit?:        number;
  offset?:       number;
}

export interface PublicVenueListFilter {
  city?: string;
  propertyType?: string;
  limit?: number;
  offset?: number;
}

// Public listing projection: deliberately excludes owner UID, personal contact
// details, UPI identifiers, moderation notes, and other host-private fields.
// Keep the eligibility predicate aligned with isVerifiedHostOwnedPublishedVenue.
const PUBLIC_VENUE_COLUMNS = {
  id: venues.id,
  slug: venues.slug,
  propertyName: venues.propertyName,
  propertyType: venues.propertyType,
  category: venues.propertyType,
  listingType: venues.listingType,
  city: venues.city,
  state: venues.state,
  price: venues.price,
  priceUnit: venues.priceUnit,
  minGuestCapacity: venues.minGuestCapacity,
  maxGuestCapacity: venues.maxGuestCapacity,
  coverImage: venues.coverImage,
  images: venues.images,
  amenities: venues.amenities,
  description: venues.description,
  shortDesc: venues.shortDesc,
  verified: venues.verified,
  featured: venues.featured,
  cancellationPolicy: venues.cancellationPolicy,
  status: venues.status,
  createdAt: venues.createdAt,
  updatedAt: venues.updatedAt,
  isClaimed: sql<boolean>`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
} as const;

/**
 * Canonical public discovery read.
 *
 * Only non-deleted, published, admin-verified records with a non-empty owner
 * identity can enter discovery, feeds, indexes, or agent search. This query
 * returns an explicit guest-safe projection rather than serializing full DB
 * rows into browser props.
 */
const PUBLIC_VENUE_DETAIL_COLUMNS = {
  id: venues.id,
  slug: venues.slug,
  propertyName: venues.propertyName,
  propertyType: venues.propertyType,
  category: venues.propertyType,
  listingType: venues.listingType,
  city: venues.city,
  state: venues.state,
  country: venues.country,
  price: venues.price,
  priceUnit: venues.priceUnit,
  minGuestCapacity: venues.minGuestCapacity,
  maxGuestCapacity: venues.maxGuestCapacity,
  coverImage: venues.coverImage,
  images: venues.images,
  amenities: venues.amenities,
  description: venues.description,
  shortDesc: venues.shortDesc,
  verified: venues.verified,
  featured: venues.featured,
  cancellationPolicy: venues.cancellationPolicy,
  seoTitle: venues.seoTitle,
  seoDescription: venues.seoDescription,
  seoKeywords: venues.seoKeywords,
  status: venues.status,
  createdAt: venues.createdAt,
  updatedAt: venues.updatedAt,
  isClaimed: sql<boolean>`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
} as const;

type PublicVenueDetailRow = Pick<
  InferSelectModel<typeof venues>,
  Exclude<keyof typeof PUBLIC_VENUE_DETAIL_COLUMNS, "category" | "isClaimed">
> & {
  category: InferSelectModel<typeof venues>["propertyType"];
  isClaimed: boolean;
};

function toPublicVenueDetail(row: PublicVenueDetailRow) {
  const parsedPrice = Number(row.price);
  return {
    ...row,
    city: row.city ?? "",
    images: row.images ?? [],
    amenities: row.amenities ?? [],
    price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
    priceUnit: row.priceUnit ?? undefined,
  };
}

export type PublicVenueDetail = ReturnType<typeof toPublicVenueDetail>;

const PUBLIC_VENUE_REVIEW_COLUMNS = {
  id: venueReviews.id,
  venueId: venueReviews.venueId,
  authorName: venueReviews.authorName,
  rating: venueReviews.rating,
  text: venueReviews.text,
  createdAt: venueReviews.createdAt,
} as const;

export type PublicVenueReview = Pick<
  InferSelectModel<typeof venueReviews>,
  keyof typeof PUBLIC_VENUE_REVIEW_COLUMNS
>;

export async function listPublicVenues(filter: PublicVenueListFilter = {}) {
  const db = getDb();
  const conds = [
    isNull(venues.deletedAt),
    eq(venues.status, "published"),
    eq(venues.verified, true),
    sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
    sql`${venues.listingType} IN ('Venue', 'Stay')`,
  ];

  if (filter.city) conds.push(eq(venues.city, filter.city));
  if (filter.propertyType) conds.push(eq(venues.propertyType, filter.propertyType as any));

  const requestedLimit = Number.isFinite(filter.limit) ? Math.floor(filter.limit!) : 50;
  const requestedOffset = Number.isFinite(filter.offset) ? Math.floor(filter.offset!) : 0;
  const safeLimit = Math.max(1, Math.min(requestedLimit, 100));
  const safeOffset = Math.max(0, requestedOffset);
  const rows = await db
    .select(PUBLIC_VENUE_COLUMNS)
    .from(venues)
    .where(and(...conds))
    .orderBy(desc(venues.createdAt))
    .limit(safeLimit)
    .offset(safeOffset);

  return rows.map(toPublicVenue);
}

type PublicVenueRow = Pick<
  InferSelectModel<typeof venues>,
  Exclude<keyof typeof PUBLIC_VENUE_COLUMNS, "category" | "isClaimed">
> & {
  category: InferSelectModel<typeof venues>["propertyType"];
  isClaimed: boolean;
};

function toPublicVenue(row: PublicVenueRow) {
  const parsedPrice = Number(row.price);
  return {
    ...row,
    city: row.city ?? "",
    description: row.description ?? "",
    images: row.images ?? [],
    amenities: row.amenities ?? [],
    // Public listings do not have a trustworthy aggregate rating in this query.
    // null means "not supplied", not a zero-star rating.
    rating: null as null,
    price: Number.isFinite(parsedPrice) && parsedPrice > 0 ? parsedPrice : null,
    priceUnit: row.priceUnit ?? undefined,
  };
}

export type PublicVenue = ReturnType<typeof toPublicVenue>;

export async function listVenues(filter: VenueListFilter = {}) {
  const db  = getDb();
  const conds: any[] = [isNull(venues.deletedAt)];
  if (filter.status)     conds.push(eq(venues.status, filter.status));
  // Public published directory must be claimed inventory, not scraped halls.
  if (filter.status === "published") {
    conds.push(sql`${venues.ownerUid} IS NOT NULL`);
  }
  if (filter.city)       conds.push(eq(venues.city, filter.city));
  if (filter.propertyType) conds.push(eq(venues.propertyType, filter.propertyType as any));
  if (filter.ownerUid)   conds.push(eq(venues.ownerUid, filter.ownerUid));
  if (filter.featuredOnly) conds.push(eq(venues.featured, true));

  const safeLimit = Math.max(1, Math.min(filter.limit ?? 50, 100));
  const safeOffset = Math.max(0, filter.offset ?? 0);
  return db
    .select()
    .from(venues)
    .where(and(...conds))
    .orderBy(desc(venues.createdAt))
    .limit(safeLimit)
    .offset(safeOffset);
}

export async function getVenueById(id: string) {
  const db = getDb();
  const rows = await db.select().from(venues).where(eq(venues.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getVenuesByIds(ids: string[]) {
  const { inArray } = await import("drizzle-orm");
  const db = getDb();
  const clean = [...new Set(ids.filter(Boolean))].slice(0, 20);
  if (clean.length === 0) return [];
  return db.select().from(venues).where(inArray(venues.id, clean));
}

export async function getVenueBySlug(slug: string) {
  const db = getDb();
  const rows = await db.select().from(venues).where(eq(venues.slug, slug)).limit(1);
  if (rows[0]) return rows[0];
  // IDs are stable share targets too (tracker falls back to id when a
  // legacy row has no slug) — one extra indexed lookup, no new surface.
  const byId = await db.select().from(venues).where(eq(venues.id, slug)).limit(1);
  return byId[0] ?? null;
}

export async function getOwnerVenues(uid: string) {
  return listVenues({ ownerUid: uid, limit: 200 });
}

export interface CreateVenueInput {
  ownerUid:    string;
  propertyName: string;
  propertyType: "Banquet Hall" | "Farmhouse" | "Resort" | "Conference Room"
              | "Marriage Garden" | "Homestay" | "Rooftop" | "Lawn" | "Hotel" | "Other";
  address?:    string;
  city?:       string;
  state?:      string;
  country?:    string;
  pincode?:    string;
  lat?:        number;
  lng?:        number;
  price:       number;
  minGuestCapacity?: number;
  maxGuestCapacity?: number;
  description?: string;
  coverImage?: string;
  images?:     string[];
  amenities?:  string[];
  ownerName?:  string;
  ownerPhone?: string;
  ownerEmail?: string;
  hostUpiId?:  string;
  listingType?: "Venue" | "Stay";
}

export async function createVenue(input: CreateVenueInput) {
  const db = getDb();
  const id = generateId("venue");
  const slug = `${slugify(input.propertyName, { lower: true, strict: true })}-${id.slice(-6)}`;

  await db.insert(venues).values({
    id,
    slug,
    listingType:  input.listingType ?? "Venue",
    propertyName: input.propertyName,
    propertyType: input.propertyType,
    address:      input.address ?? null,
    city:         input.city ?? null,
    state:        input.state ?? null,
    country:      input.country ?? "India",
    pincode:      input.pincode ?? null,
    lat:          input.lat ?? null,
    lng:          input.lng ?? null,
    price:        String(input.price),
    minGuestCapacity: input.minGuestCapacity ?? null,
    maxGuestCapacity: input.maxGuestCapacity ?? null,
    description:  input.description ?? null,
    coverImage:   input.coverImage ?? null,
    images:       input.images ?? [],
    amenities:    input.amenities ?? [],
    ownerUid:     input.ownerUid,
    ownerName:    input.ownerName ?? null,
    ownerPhone:   input.ownerPhone ?? null,
    ownerEmail:   input.ownerEmail ?? null,
    hostUpiId:    input.hostUpiId ?? null,
    status:       "pending",
  });
  return id;
}

export async function updateVenueStatus(id: string, status: "draft" | "pending" | "published" | "rejected" | "inactive" | "deleted") {
  const db = getDb();
  await db
    .update(venues)
    .set({ status, updatedAt: new Date() })
    .where(eq(venues.id, id));
}

export async function softDeleteVenue(id: string) {
  const db = getDb();
  await db
    .update(venues)
    .set({ deletedAt: new Date(), status: "deleted" })
    .where(eq(venues.id, id));
}

export async function countVenuesByStatus() {
  const db = getDb();
  const rows = await db
    .select({ status: venues.status, count: sql<number>`count(*)::int` })
    .from(venues)
    .where(isNull(venues.deletedAt))
    .groupBy(venues.status);
  return rows;
}

export async function listVenueReviews(venueId: string, limit = 20) {
  const db = getDb();
  return db
    .select()
    .from(venueReviews)
    .where(and(eq(venueReviews.venueId, venueId), isNull(venueReviews.deletedAt)))
    .orderBy(desc(venueReviews.createdAt))
    .limit(limit);
}

export interface UpdateVenueInput {
  propertyName?: string;
  slug?: string;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  pincode?: string | null;
  lat?: number | null;
  lng?: number | null;
  price?: string;
  minGuestCapacity?: number | null;
  maxGuestCapacity?: number | null;
  description?: string | null;
  coverImage?: string | null;
  images?: any;
  amenities?: any;
  ownerUid?: string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerEmail?: string | null;
  hostUpiId?: string | null;
  status?: "draft" | "pending" | "published" | "rejected" | "inactive" | "deleted" | "unclaimed";
  verified?: boolean;
  featured?: boolean;
}

export async function updateVenue(id: string, patch: UpdateVenueInput): Promise<void> {
  const db = getDb();
  const { eq } = await import("drizzle-orm");
  await db.update(venues).set({ ...patch, updatedAt: new Date() } as any).where(eq(venues.id, id));
}



/**
 * Resolve one guest-visible venue by ID using exactly the same eligibility
 * predicate and guest-safe projection as public discovery. This prevents
 * public detail APIs and assistants from fetching full host-private rows.
 */
export async function getPublicVenueById(id: string) {
  const db = getDb();
  const rows = await db
    .select(PUBLIC_VENUE_COLUMNS)
    .from(venues)
    .where(and(
      eq(venues.id, id),
      isNull(venues.deletedAt),
      eq(venues.status, "published"),
      eq(venues.verified, true),
      sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
      sql`${venues.listingType} IN ('Venue', 'Stay')`,
    ))
    .limit(1);
  return rows[0] ? toPublicVenue(rows[0]) : null;
}


/**
 * Public detail-page read.
 *
 * Verified host-owned listings may render their quote page. Legacy ownerless
 * imports may render a claim-only page, but never the quote form. Both branches
 * use an allowlisted public projection; host contacts, UIDs, UPI, address-level
 * location, coordinates, and moderation metadata are never fetched here.
 */
export async function getPublicVenuePageBySlug(slugOrId: string) {
  const db = getDb();
  const verifiedHostOwned = and(
    eq(venues.status, "published"),
    eq(venues.verified, true),
    sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
    sql`${venues.listingType} IN ('Venue', 'Stay')`,
  );
  const legacyClaimOnly = and(
    inArray(venues.status, ["published", "unclaimed"]),
    sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NULL`,
    sql`${venues.listingType} IN ('Venue', 'Stay')`,
  );
  const rows = await db
    .select(PUBLIC_VENUE_DETAIL_COLUMNS)
    .from(venues)
    .where(and(
      isNull(venues.deletedAt),
      or(eq(venues.slug, slugOrId), eq(venues.id, slugOrId)),
      or(verifiedHostOwned, legacyClaimOnly),
    ))
    .limit(1);
  return rows[0] ? toPublicVenueDetail(rows[0]) : null;
}

/**
 * Guest-safe review feed. Deliberately excludes author UID and any moderation
 * or internal columns from the browser-facing detail-page read.
 */
export async function listPublicVenueReviews(venueId: string, requestedLimit = 10) {
  const db = getDb();
  const limit = Math.max(1, Math.min(Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : 10, 10));
  return db
    .select(PUBLIC_VENUE_REVIEW_COLUMNS)
    .from(venueReviews)
    .where(and(eq(venueReviews.venueId, venueId), isNull(venueReviews.deletedAt)))
    .orderBy(desc(venueReviews.createdAt))
    .limit(limit);
}
