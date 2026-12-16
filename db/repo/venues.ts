// db/repo/venues.ts — Venues data access
import { and, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { getDb, dbAtomic } from "../client";
import { venues, venueReviews } from "../schema";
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

export async function listVenues(filter: VenueListFilter = {}) {
  const db  = getDb();
  const conds: SQL[] = [isNull(venues.deletedAt)];
  if (filter.status)     conds.push(eq(venues.status, filter.status));
  // Public published directory must be claimed inventory, not scraped halls.
  if (filter.status === "published") {
    conds.push(sql`${venues.ownerUid} IS NOT NULL`);
  }
  if (filter.city)       conds.push(eq(venues.city, filter.city));
  if (filter.propertyType) {
    conds.push(eq(venues.propertyType, filter.propertyType as typeof venues.propertyType.enumValues[number]));
  }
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

/**
 * Guest-safe column projection for the public directory page.
 *
 * app/venues/page.tsx hands its rows to a client component, so every column
 * selected here is serialised into the HTML/RSC payload of an anonymous
 * request. Selecting whole rows (`select()`) shipped each host's email, phone,
 * UPI handle and uid to every visitor — 100 hosts per /venues load — which is
 * exactly the disclosure app/api/venues and app/api/venues/[id] project away
 * from. Anything a card or the filter engine does not need must not be added
 * to this object.
 */
export const PUBLIC_DIRECTORY_COLUMNS = {
  id:                 venues.id,
  slug:               venues.slug,
  propertyName:       venues.propertyName,
  propertyType:       venues.propertyType,
  listingType:        venues.listingType,
  city:               venues.city,
  state:              venues.state,
  price:              venues.price,
  priceUnit:          venues.priceUnit,
  minGuestCapacity:   venues.minGuestCapacity,
  maxGuestCapacity:   venues.maxGuestCapacity,
  coverImage:         venues.coverImage,
  images:             venues.images,
  amenities:          venues.amenities,
  shortDesc:          venues.shortDesc,
  cancellationPolicy: venues.cancellationPolicy,
  verified:           venues.verified,
  featured:           venues.featured,
  status:             venues.status,
  createdAt:          venues.createdAt,
} as const;

/** Public directory rows: published, claimed, live, newest first. */
export async function listPublicDirectoryVenues(limit = 100) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 100, 100));
  return db
    .select(PUBLIC_DIRECTORY_COLUMNS)
    .from(venues)
    .where(and(
      eq(venues.status, "published"),
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL`,
    ))
    .orderBy(desc(venues.createdAt))
    .limit(safeLimit);
}

export type PublicDirectoryVenue = Awaited<ReturnType<typeof listPublicDirectoryVenues>>[number];

/**
 * Slug-only projection for sitemap / IndexNow sweeps.
 *
 * `listVenues()` deliberately clamps to 100 rows for page rendering, which
 * silently capped SEO indexing at the newest 100 listings while
 * /api/seo/index-all advertised a 2,500-document cap. These purpose-built
 * projections carry their own bounded limit and select only what the consumer
 * needs, so a real sweep is possible without changing pagination semantics.
 */
export async function listPublishedVenueSlugs(limit = 2500) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 2500, 2500));
  return db
    .select({ slug: venues.slug })
    .from(venues)
    .where(and(
      eq(venues.status, "published"),
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL`,
    ))
    .orderBy(desc(venues.createdAt))
    .limit(safeLimit);
}

/**
 * Slug + timestamp projection for the sitemap.
 *
 * The sitemap used to page through `listVenues()` — full rows including
 * description, images, amenities and rules — up to 50 pages of 100, then do
 * the same sweep again for the city list. Two full-table reads with all text
 * columns, on every crawler hit. This projection selects the two columns the
 * XML actually needs and reads the same partial index as the directory.
 */
export async function listPublishedVenueSitemapEntries(limit = 50000) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 50000, 50000));
  return db
    .select({ slug: venues.slug, updatedAt: venues.updatedAt })
    .from(venues)
    .where(and(
      eq(venues.status, "published"),
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL`,
    ))
    .orderBy(desc(venues.updatedAt))
    .limit(safeLimit);
}

/**
 * Distinct cities that actually have published, claimed inventory.
 *
 * City landing pages were previously derived from an unfiltered venue sweep,
 * so cities whose only rows were unpublished or unclaimed produced sitemap and
 * IndexNow URLs for pages with no bookable inventory.
 */
export async function listPublishedVenueCities(limit = 500) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 500, 1000));
  const rows = await db
    .selectDistinct({ city: venues.city })
    .from(venues)
    .where(and(
      eq(venues.status, "published"),
      isNull(venues.deletedAt),
      sql`${venues.ownerUid} IS NOT NULL`,
      sql`${venues.city} IS NOT NULL`,
    ))
    .limit(safeLimit);
  return rows
    .map((r) => r.city)
    .filter((city): city is string => typeof city === "string" && city.length > 0);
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

export async function hardDeleteVenue(id: string) {
  // Atomic: if the venue delete is blocked by a dependent booking (FK
  // RESTRICT) or any other failure, the review delete rolls back too.
  return dbAtomic(async (tx) => {
    await tx.delete(venueReviews).where(eq(venueReviews.venueId, id));
    await tx.delete(venues).where(eq(venues.id, id));
  });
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
  images?: string[];
  amenities?: string[];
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
  await db
    .update(venues)
    .set({ ...patch, updatedAt: new Date() } as Partial<typeof venues.$inferInsert>)
    .where(eq(venues.id, id));
}
