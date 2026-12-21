// db/repo/venues.ts — Venues data access
import { and, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { getDb, dbAtomic } from "../client";
import { venues, venueReviews, leads, bookings } from "../schema";
import { generateId } from "@/lib/id";
import slugify from "slugify";
import { auditTx, type AuditActor } from "@/lib/audit";
import { getPriceUnitLabel, parsePublicPrice } from "@/lib/pricing";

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
 * Canonical SQL predicate for public inventory.
 *
 * Every public surface uses this list through the repository functions below.
 * The rules are the same as lib/venueVisibility.isPublicVenueEligible:
 * published, verified, non-empty owner, not deleted and Venue/Stay. A missing
 * fact fails closed.
 *
 * Price and price unit are deliberately absent. Citiviser is quote-led, so a
 * listing without a published rate stays discoverable and shows "Price on
 * request". Price is enforced only where a numeric rate is needed: price
 * filtering, price sorting and price comparison use
 * `hasKnownPublicPrice` / `parsePublicPrice` in lib/pricing.ts.
 */
export function publicVenueConditions(): SQL[] {
  return [
    eq(venues.status, "published"),
    eq(venues.verified, true),
    isNull(venues.deletedAt),
    sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
    sql`${venues.listingType} IN ('Venue', 'Stay')`,
  ];
}

/** Guest-safe projection shared by the directory, feeds and search. */
export const PUBLIC_VENUE_COLUMNS = {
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
  updatedAt:          venues.updatedAt,
} as const;

/** Detail projection adds only public SEO copy and a derived claim marker. */
export const PUBLIC_VENUE_DETAIL_COLUMNS = {
  ...PUBLIC_VENUE_COLUMNS,
  country:        venues.country,
  description:    venues.description,
  seoTitle:       venues.seoTitle,
  seoDescription: venues.seoDescription,
  seoKeywords:    venues.seoKeywords,
  isClaimed:      sql<boolean>`NULLIF(BTRIM(${venues.ownerUid}), '') IS NOT NULL`,
} as const;

export type PublicVenue = {
  id: string;
  slug: string;
  propertyName: string;
  propertyType: typeof venues.propertyType.enumValues[number];
  category: typeof venues.propertyType.enumValues[number];
  listingType: string | null;
  city: string;
  state: string | null;
  price: number | null;
  priceUnit: "day" | "night" | "event" | "hour" | null;
  minGuestCapacity: number | null;
  maxGuestCapacity: number | null;
  coverImage: string | null;
  images: string[];
  amenities: string[];
  shortDesc: string | null;
  cancellationPolicy: typeof venues.cancellationPolicy.enumValues[number] | null;
  verified: boolean;
  featured: boolean;
  status: typeof venues.status.enumValues[number];
  createdAt: Date;
  updatedAt: Date;
  rating: null;
};

export type PublicVenueDetail = PublicVenue & {
  country: string | null;
  description: string;
  seoTitle: string | null;
  seoDescription: string | null;
  seoKeywords: string[];
  isClaimed: boolean;
  // Legacy display fields are intentionally absent from the projection. They
  // are optional so the detail view can keep its optional blocks without a
  // full-row read; none of them is ever serialized.
  location?: string;
  capacity?: number;
  spatialVibe?: string;
  pricingBreakdown?: { basePrice: number; securityDeposit: number; cleaningFee?: number };
  houseRules?: readonly string[];
  alcoholPolicy?: string;
  djMusicPolicy?: string;
  petPolicy?: string;
  cateringPolicy?: string;
  decorPolicy?: string;
};

function toPublicVenue(row: {
  id: string;
  slug: string;
  propertyName: string;
  propertyType: typeof venues.propertyType.enumValues[number];
  listingType: string | null;
  city: string | null;
  state: string | null;
  price: unknown;
  priceUnit: string | null;
  minGuestCapacity: number | null;
  maxGuestCapacity: number | null;
  coverImage: string | null;
  images: string[] | null;
  amenities: string[] | null;
  shortDesc: string | null;
  cancellationPolicy: typeof venues.cancellationPolicy.enumValues[number] | null;
  verified: boolean;
  featured: boolean;
  status: typeof venues.status.enumValues[number];
  createdAt: Date;
  updatedAt: Date;
}): PublicVenue {
  return {
    id: row.id,
    slug: row.slug,
    propertyName: row.propertyName,
    propertyType: row.propertyType,
    category: row.propertyType,
    listingType: row.listingType === "Venue" || row.listingType === "Stay"
      ? row.listingType
      : null,
    city: row.city ?? "",
    state: row.state,
    price: parsePublicPrice(row.price),
    priceUnit: getPriceUnitLabel(row.priceUnit),
    minGuestCapacity: row.minGuestCapacity,
    maxGuestCapacity: row.maxGuestCapacity,
    coverImage: row.coverImage,
    images: row.images ?? [],
    amenities: row.amenities ?? [],
    shortDesc: row.shortDesc,
    cancellationPolicy: row.cancellationPolicy,
    verified: row.verified,
    featured: row.featured,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    // No trustworthy aggregate rating exists on this query. null means
    // unknown, never a zero-star rating.
    rating: null,
  };
}

export interface PublicVenueListFilter {
  city?: string;
  propertyType?: string;
  limit?: number;
  offset?: number;
}

/** Canonical public inventory read. Every public channel calls this. */
export async function listPublicVenues(filter: PublicVenueListFilter = {}) {
  const db = getDb();
  const conds = publicVenueConditions();
  if (filter.city) conds.push(eq(venues.city, filter.city.slice(0, 80)));
  // An AI plan or query string can carry an arbitrary category. Ignore an
  // unknown value instead of sending it to the Postgres enum and failing 500.
  const allowedPropertyTypes = new Set<string>(venues.propertyType.enumValues);
  if (filter.propertyType && allowedPropertyTypes.has(filter.propertyType)) {
    conds.push(eq(
      venues.propertyType,
      filter.propertyType as typeof venues.propertyType.enumValues[number],
    ));
  }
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
  return rows.map((row) => toPublicVenue(row));
}

/** Count for the homepage stats. Uses the same predicate as the grid. */
export async function countPublicVenues(): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(venues)
    .where(and(...publicVenueConditions()));
  return Number(rows[0]?.count ?? 0);
}

/** Slug-only projection for sitemap / IndexNow sweeps. */
export async function listPublicVenueSlugs(limit = 2500) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 2500, 2500));
  return db
    .select({ slug: venues.slug })
    .from(venues)
    .where(and(...publicVenueConditions()))
    .orderBy(desc(venues.createdAt))
    .limit(safeLimit);
}

/** Slug + timestamp projection for the sitemap. */
export async function listPublicVenueSitemapEntries(limit = 50000) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 50000, 50000));
  return db
    .select({ slug: venues.slug, updatedAt: venues.updatedAt })
    .from(venues)
    .where(and(...publicVenueConditions()))
    .orderBy(desc(venues.updatedAt))
    .limit(safeLimit);
}

/** Distinct cities that actually have public inventory. */
export async function listPublicVenueCities(limit = 500) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 500, 1000));
  const rows = await db
    .selectDistinct({ city: venues.city })
    .from(venues)
    .where(and(...publicVenueConditions(), sql`${venues.city} IS NOT NULL`))
    .limit(safeLimit);
  return rows
    .map((r) => r.city)
    .filter((city): city is string => typeof city === "string" && city.length > 0);
}

/**
 * Canonical public detail lookup.
 *
 * Returns either a quote-eligible public listing or an ownerless legacy claim
 * page. Pending, rejected, deleted and incomplete listings return null. The
 * row never carries the owner UID, host contact, payout, address or KYC data.
 */
export async function getPublicVenuePageBySlug(slug: string) {
  if (!slug || slug.length > 160) return null;
  const db = getDb();
  const claimOnly = and(
    sql`${venues.status} IN ('published', 'unclaimed')`,
    sql`${venues.listingType} IN ('Venue', 'Stay')`,
    sql`NULLIF(BTRIM(${venues.ownerUid}), '') IS NULL`,
    isNull(venues.deletedAt),
  );
  const rows = await db
    .select(PUBLIC_VENUE_DETAIL_COLUMNS)
    .from(venues)
    .where(and(
      sql`(${venues.slug} = ${slug} OR ${venues.id} = ${slug})`,
      sql`(${and(...publicVenueConditions())} OR ${claimOnly})`,
    ))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...toPublicVenue(row),
    country: row.country,
    description: row.description ?? "",
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoKeywords: row.seoKeywords ?? [],
    isClaimed: row.isClaimed === true,
  } satisfies PublicVenueDetail;
}

/** Canonical public detail lookup for APIs and AI tools (never claim pages). */
export async function getPublicVenueById(id: string) {
  if (!id || id.length > 120) return null;
  const db = getDb();
  const rows = await db
    .select(PUBLIC_VENUE_DETAIL_COLUMNS)
    .from(venues)
    .where(and(eq(venues.id, id), ...publicVenueConditions()))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    ...toPublicVenue(row),
    country: row.country,
    description: row.description ?? "",
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoKeywords: row.seoKeywords ?? [],
    isClaimed: row.isClaimed === true,
  } satisfies PublicVenueDetail;
}

/** Canonical projection for several IDs, used by AI retrieval-augmented answers. */
export async function getPublicVenuesByIds(ids: string[]) {
  const db = getDb();
  const clean = [...new Set(ids.filter(Boolean))].slice(0, 20);
  if (clean.length === 0) return [];
  const rows = await db
    .select(PUBLIC_VENUE_DETAIL_COLUMNS)
    .from(venues)
    .where(and(inArray(venues.id, clean), ...publicVenueConditions()));
  return rows.map((row) => ({
    ...toPublicVenue(row),
    country: row.country,
    description: row.description ?? "",
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoKeywords: row.seoKeywords ?? [],
    isClaimed: row.isClaimed === true,
  } satisfies PublicVenueDetail));
}

/** Guest-safe reviews: no author account identifier reaches a public page. */
export async function listPublicVenueReviews(venueId: string, limit = 10) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Math.trunc(limit) || 10, 50));
  return db
    .select({
      id: venueReviews.id,
      venueId: venueReviews.venueId,
      authorName: venueReviews.authorName,
      rating: venueReviews.rating,
      text: venueReviews.text,
      createdAt: venueReviews.createdAt,
    })
    .from(venueReviews)
    .where(and(eq(venueReviews.venueId, venueId), isNull(venueReviews.deletedAt)))
    .orderBy(desc(venueReviews.createdAt))
    .limit(safeLimit);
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
  /** null for administrative seed records that have no genuine host owner yet. */
  ownerUid:    string | null;
  /** Defaults to "pending". Admin seed records use "unclaimed". */
  status?:     "pending" | "unclaimed";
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
    status:       input.status ?? "pending",
    verified:     false,
  });
  return id;
}

/**
 * Archive-first venue deletion (F-042). A venue with any lead, booking or
 * review history is soft-deleted so leads/reviews/payment evidence are never
 * cascade-erased. Only a pristine venue with no dependent history is removed
 * physically (inside one transaction, with reviews deleted in the same tx).
 * Mandatory audit row is written in the same transaction.
 */
export async function hardDeleteVenue(
  id: string,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  return dbAtomic(async (tx) => {
    const venueRows = await tx
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.id, id))
      .limit(1)
      .for("update");
    if (venueRows.length === 0) return;

    const leadRows = await tx
      .select({ id: leads.id })
      .from(leads)
      .where(eq(leads.venueId, id))
      .limit(1);
    const bookingRows = await tx
      .select({ id: bookings.id })
      .from(bookings)
      .where(eq(bookings.venueId, id))
      .limit(1);
    const reviewRows = await tx
      .select({ id: venueReviews.id })
      .from(venueReviews)
      .where(eq(venueReviews.venueId, id))
      .limit(1);

    const hasHistory = leadRows.length > 0 || bookingRows.length > 0 || reviewRows.length > 0;
    const now = new Date();
    if (hasHistory) {
      await tx
        .update(venues)
        .set({ deletedAt: now, status: "deleted", verified: false, updatedAt: now })
        .where(eq(venues.id, id));
      await auditTx(tx, {
        actor: options.actor ?? {},
        action: "venue.admin.archive",
        target: { type: "venue", id },
        metadata: {
          reason: options.reason ?? "Archived by administrator",
          hasLeads: leadRows.length > 0,
          hasBookings: bookingRows.length > 0,
          hasReviews: reviewRows.length > 0,
        },
      });
      return;
    }

    await tx.delete(venueReviews).where(eq(venueReviews.venueId, id));
    await tx.delete(venues).where(eq(venues.id, id));
    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "venue.admin.delete",
      target: { type: "venue", id },
      metadata: { reason: options.reason ?? "Deleted by administrator" },
    });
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

