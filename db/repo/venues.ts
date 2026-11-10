// db/repo/venues.ts — Venues data access
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { dbAtomic, getDb } from "../client";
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

export async function listVenues(filter: VenueListFilter = {}) {
  const db  = getDb();
  const conds: any[] = [isNull(venues.deletedAt)];
  if (filter.status)     conds.push(eq(venues.status, filter.status));
  // Public published directory must be claimed inventory, not scraped halls.
  if (filter.status === "published") {
    // Public inventory requires all three gates: reviewed listing, canonical
    // active host profile, and current ownership. Unclaimed/legacy rows are
    // intentionally excluded rather than silently upgraded.
    conds.push(eq(venues.verified, true));
      conds.push(sql`${venues.price} >= 500
        AND ${venues.priceUnit} IS NOT NULL
        AND BTRIM(${venues.priceUnit}) <> ''
        AND (
          (${venues.listingType} = 'Venue' AND ${venues.priceUnit} IN ('per_event', 'per_day', 'per_hour', 'per_person'))
          OR
          (${venues.listingType} = 'Stay' AND ${venues.priceUnit} IN ('per_night', 'per_month'))
        )`);
    conds.push(sql`${venues.ownerUid} IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.users AS listing_owner
      WHERE listing_owner.id = ${venues.ownerUid}
        AND listing_owner.supabase_uid = listing_owner.id
        AND listing_owner.is_host = TRUE
        AND listing_owner.role IN ('host', 'admin')
        AND listing_owner.deleted_at IS NULL
    )`);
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
  priceUnit?:  string | null;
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
    priceUnit:    input.priceUnit ?? null,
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

export async function updateVenueStatus(id: string, status: "draft" | "pending" | "rejected" | "inactive" | "deleted") {
  const db = getDb();
  await db
    .update(venues)
    .set({ status, verified: false, updatedAt: new Date() })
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
  ownerName?: string | null;
  ownerPhone?: string | null;
  ownerEmail?: string | null;
  hostUpiId?: string | null;
  status?: "draft" | "pending" | "rejected" | "inactive" | "deleted" | "unclaimed";
  featured?: boolean;
}

export async function updateVenue(id: string, patch: UpdateVenueInput): Promise<void> {
  if ((patch as { status?: string }).status === "published" || (patch as { verified?: boolean }).verified === true) {
    throw new Error("Publishing a venue requires the evidence-backed verification workflow.");
  }
  await dbAtomic(async (tx) => {
    const rows = await tx
      .select({
        id: venues.id,
        status: venues.status,
        verified: venues.verified,
        deletedAt: venues.deletedAt,
      })
      .from(venues)
      .where(eq(venues.id, id))
      .limit(1)
      .for("update");
    const current = rows[0];
    if (!current || current.deletedAt) {
      throw new Error("Venue not found or no longer available.");
    }
    if (current.status === "published" || current.verified) {
      throw new Error("A published or reviewed listing must be edited by its current host. Host edits automatically invalidate publication review.");
    }
    await tx.update(venues)
      .set({ ...patch, verified: false, updatedAt: new Date() } as any)
      .where(eq(venues.id, id));
  });
}
