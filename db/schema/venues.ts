// db/schema/venues.ts — Venues + reviews + images
//
// Three tables: venues (one), venue_images (many), venue_reviews (many).
// Reviews live as a separate table rather than a JSONB column because:
//   1. We query them independently (avg rating, recent reviews).
//   2. They grow without bound — pulling a venue doc with 1000 reviews
//      into the API would balloon the response size.
//   3. Aggregations are cheap in SQL.

import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  numeric,
  real,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users";

export const venueStatusEnum = pgEnum("venue_status", [
  "draft", "pending", "published", "rejected", "inactive", "deleted", "unclaimed",
]);

export const venueCategoryEnum = pgEnum("venue_category", [
  "Banquet Hall", "Farmhouse", "Resort", "Conference Room",
  "Marriage Garden", "Homestay", "Rooftop", "Lawn", "Hotel", "Other",
]);

export const venueRuleStatusEnum = pgEnum("venue_rule_status", [
  "Allowed", "Not Allowed", "With Permission", "Paid Extra",
]);

export const cancellationPolicyEnum = pgEnum("cancellation_policy", [
  "Flexible", "Moderate", "Strict", "Non-Refundable",
]);

export const venues = pgTable(
  "venues",
  {
    id:           text("id").primaryKey(),   // Firestore doc ID preserved

    // Listing type
    listingType:  text("listing_type"),       // "Venue" | "Stay"
    propertyName: text("property_name").notNull(),
    propertyType: venueCategoryEnum("property_type").notNull(),
    slug:         text("slug").notNull(),

    // Location
    address:      text("address"),
    city:         text("city"),
    state:        text("state"),
    country:      text("country").default("India"),
    pincode:      text("pincode"),
    lat:          real("lat"),
    lng:          real("lng"),

    // Pricing
    price:        numeric("price", { precision: 12, scale: 2 }).notNull(),
    priceUnit:    text("price_unit").default("per_event"),

    // Capacity
    minGuestCapacity: integer("min_guest_capacity"),
    maxGuestCapacity: integer("max_guest_capacity"),

    // Description
    description:  text("description"),
    shortDesc:    text("short_desc"),

    // Media
    coverImage:   text("cover_image"),
    images:       text("images").array().default([]),   // array of URLs

    // Rules / amenities (JSONB kept as text for portability)
    amenities:    text("amenities").array().default([]),
    rules:        text("rules"),

    // Contact
    ownerUid:     text("owner_uid").references(() => users.id, { onDelete: "set null" }),
    ownerName:    text("owner_name"),
    ownerPhone:   text("owner_phone"),
    ownerEmail:   text("owner_email"),
    hostUpiId:    text("host_upi_id"),

    // Status
    status:       venueStatusEnum("status").notNull().default("pending"),
    verified:     boolean("verified").notNull().default(false),
    featured:     boolean("featured").notNull().default(false),

    // Cancellation
    cancellationPolicy: cancellationPolicyEnum("cancellation_policy").default("Moderate"),

    // SEO
    seoTitle:       text("seo_title"),
    seoDescription: text("seo_description"),
    seoKeywords:    text("seo_keywords").array().default([]),

    // Audit
    createdAt:    timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:    timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt:    timestamp("deleted_at", { withTimezone: true }),
    schemaVersion: integer("schema_version").notNull().default(2),
  },
  (t) => ({
    slugIdx:          uniqueIndex("venues_slug_idx").on(t.slug).where(sql`${t.deletedAt} IS NULL`),
    statusIdx:        index("venues_status_idx").on(t.status, t.createdAt.desc()),
    statusCityIdx:    index("venues_status_city_idx").on(t.status, t.city, t.createdAt.desc()),
    statusTypeIdx:    index("venues_status_type_idx").on(t.status, t.propertyType, t.city),
    ownerIdx:         index("venues_owner_idx").on(t.ownerUid, t.status, t.updatedAt.desc()),
    featuredIdx:      index("venues_featured_idx").on(t.featured).where(sql`${t.featured} = true`),
    // Exact predicate of the public directory (homepage, /venues, sitemap and
    // IndexNow slug/city sweeps). With this partial index the planner knows
    // every entry qualifies, so `ORDER BY created_at DESC LIMIT n` stops after
    // n entries instead of scanning and sorting every published row: measured
    // 71 ms -> 0.18 ms at 200k venues (docs/OPERATIONS.md §4).
    publicDirectoryIdx: index("venues_public_directory_idx")
      .on(t.createdAt.desc())
      .where(sql`${t.status} = 'published' AND ${t.deletedAt} IS NULL AND ${t.ownerUid} IS NOT NULL`),
  })
);

export const venueReviews = pgTable(
  "venue_reviews",
  {
    id:        text("id").primaryKey(),
    venueId:   text("venue_id").notNull().references(() => venues.id, { onDelete: "cascade" }),
    authorUid: text("author_uid").references(() => users.id, { onDelete: "set null" }),
    authorName: text("author_name"),
    rating:    integer("rating").notNull(),    // 1-5
    text:      text("text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => ({
    venueIdx: index("venue_reviews_venue_idx").on(t.venueId, t.createdAt.desc()),
    authorIdx: index("venue_reviews_author_idx").on(t.authorUid),
  })
);

export type Venue = typeof venues.$inferSelect;
export type NewVenue = typeof venues.$inferInsert;
export type VenueReview = typeof venueReviews.$inferSelect;
export type NewVenueReview = typeof venueReviews.$inferInsert;
