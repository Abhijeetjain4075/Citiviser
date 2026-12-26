// db/schema/leads.ts — Leads (guest inquiries) + bookings
//
// Leads and bookings are separate tables because they have different
// lifecycles: a lead is a pre-quote inquiry, a booking is a confirmed
// reservation. The bookings.lead_id column is a nullable FK so lead-
// flow bookings can link back to the originating inquiry.

import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  numeric,
  index,
  uniqueIndex,
  pgEnum,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { users } from "./users";
import { venues } from "./venues";

export const leadStatusEnum = pgEnum("lead_status", [
  "new", "pinged", "quoted", "pending_utr", "accepted",
  "rejected", "expired", "archived", "cancelled", "paid",
]);

export const leads = pgTable(
  "leads",
  {
    id:        text("id").primaryKey(),

    venueId:   text("venue_id").notNull().references(() => venues.id, { onDelete: "cascade" }),
    ownerUid:  text("owner_uid").references(() => users.id, { onDelete: "set null" }),
    guestUid:  text("guest_uid").references(() => users.id, { onDelete: "set null" }),

    // Guest info
    guestName:  text("guest_name").notNull(),
    guestEmail: text("guest_email").notNull(),
    guestPhone: text("guest_phone").notNull(),

    // Event details. `eventDate` is the range start for every row: the event
    // day, or the stay check-in day. Stay truth lives in the stay_* columns.
    eventDate:    text("event_date").notNull(),         // YYYY-MM-DD
    // 0021: explicit product semantics. Legacy rows are events, never stays.
    dateMode:     text("date_mode").notNull().default("event"), // event | stay
    stayCheckIn:  text("stay_check_in"),                // YYYY-MM-DD, equals eventDate
    stayCheckOut: text("stay_check_out"),               // YYYY-MM-DD, exclusive
    stayNights:   integer("stay_nights"),
    guestCount:   integer("guest_count").notNull(),
    eventType:    text("event_type").notNull(),
    message:      text("message"),
    timeSlot:     text("time_slot"),

    // Host quote
    hostQuote:        text("host_quote"),
    hostQuoteAmount:  numeric("host_quote_amount", { precision: 12, scale: 2 }),
    // 0021: quote terms. A total is never interpreted without its unit.
    quoteUnit:          text("quote_unit"),            // night | stay | event | hour
    quoteNights:        integer("quote_nights"),
    quoteNightlyRate:   numeric("quote_nightly_rate", { precision: 12, scale: 2 }),
    quoteFees:          numeric("quote_fees", { precision: 12, scale: 2 }).notNull().default("0"),
    quoteTaxesIncluded: boolean("quote_taxes_included").notNull().default(false),
    quoteTaxesNote:     text("quote_taxes_note"),
    hostViewedAt:     timestamp("host_viewed_at", { withTimezone: true }),
    readByHost:       boolean("read_by_host").notNull().default(false),

    // Status
    status:      leadStatusEnum("status").notNull().default("new"),
    expiresAt:   timestamp("expires_at", { withTimezone: true }),
    // Client retry key: a repeated inquiry submit returns the original lead.
    idempotencyKey: text("idempotency_key"),

    // Audit
    createdAt:   timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:   timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt:   timestamp("deleted_at", { withTimezone: true }),
    schemaVersion: integer("schema_version").notNull().default(2),
  },
  (t) => ({
    venueIdx:  index("leads_venue_idx").on(t.venueId, t.status, t.createdAt.desc()),
    ownerIdx:  index("leads_owner_idx").on(t.ownerUid, t.status, t.createdAt.desc()),
    guestIdx:  index("leads_guest_idx").on(t.guestUid, t.status, t.createdAt.desc()),
    expiresIdx: index("leads_expires_idx").on(t.expiresAt),
    // Matches the admin queue's soft-delete filter and stable keyset order.
    adminQueueIdx: index("leads_admin_queue_idx")
      .on(t.createdAt.desc(), t.id.desc())
      .where(sql`${t.deletedAt} IS NULL`),
    // 0020: one inquiry per client retry key.
    idempotencyKeyUnique: uniqueIndex("leads_idempotency_key_unique")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
  })
);

export const bookingStatusEnum = pgEnum("booking_status", [
  "slot_locked", "utr_submitted", "confirmed", "completed", "cancelled", "refunded",
]);

export const bookings = pgTable(
  "bookings",
  {
    id:         text("id").primaryKey(),

    // Venue + host
    venueId:    text("venue_id").notNull().references(() => venues.id, { onDelete: "restrict" }),
    venueSlug:  text("venue_slug"),
    venueName:  text("venue_name").notNull(),     // denormalized for guest UI
    venueCity:  text("venue_city"),
    venueImage: text("venue_image"),
    leadId:     text("lead_id").references(() => leads.id, { onDelete: "set null" }),

    // Host
    ownerUid:   text("owner_uid").notNull().references(() => users.id, { onDelete: "restrict" }),
    ownerEmail: text("owner_email").notNull(),
    hostName:   text("host_name"),
    hostPhone:  text("host_phone"),
    hostUpiId:  text("host_upi_id").notNull(),

    // Guest
    guestUid:   text("guest_uid").notNull().references(() => users.id, { onDelete: "restrict" }),
    guestName:  text("guest_name").notNull(),
    guestEmail: text("guest_email").notNull(),
    guestPhone: text("guest_phone").notNull(),
    guestIdDocumentUrl: text("guest_id_document_url"),

    // Event
    eventDate:        text("event_date").notNull(),     // YYYY-MM-DD
    checkoutDate:     text("checkout_date"),            // YYYY-MM-DD for stays
    nights:           integer("nights"),                // NULL for a one-day event
    nightlyRate:      numeric("nightly_rate", { precision: 12, scale: 2 }),
    feesAmount:       numeric("fees_amount", { precision: 12, scale: 2 }).notNull().default("0"),
    // 0022: quote tax statement, carried onto the booking.
    taxesIncluded:    boolean("taxes_included").notNull().default(false),
    timeSlot:         text("time_slot").notNull(),      // "HH:MM" or "TBD" for lead-flow
    guestCount:       integer("guest_count").notNull(),
    eventType:        text("event_type").notNull(),
    specialRequests:  text("special_requests"),

    // Money
    totalAmount:       numeric("total_amount",      { precision: 12, scale: 2 }).notNull(),
    advancePercentage: integer("advance_percentage").notNull().default(20),
    advanceAmount:     numeric("advance_amount",    { precision: 12, scale: 2 }).notNull(),
    balanceAmount:     numeric("balance_amount",    { precision: 12, scale: 2 }).notNull(),
    platformFee:       integer("platform_fee").notNull().default(0),

    // UTR
    utr:               text("utr"),
    utrSubmittedAt:    timestamp("utr_submitted_at", { withTimezone: true }),
    utrVerified:       boolean("utr_verified").notNull().default(false),
    utrVerifiedAt:     timestamp("utr_verified_at",   { withTimezone: true }),
    utrRejectedReason: text("utr_rejected_reason"),

    // Status
    status:     bookingStatusEnum("status").notNull().default("slot_locked"),
    cancelledBy: text("cancelled_by"),            // host | guest | admin | system
    cancelIdempotencyKey: text("cancel_idempotency_key"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    // DEPRECATED (0022): old calculated/refund amount. New code reads/writes
    // refundDueAmount (policy calculation) and refundReported* (host report).
    refundAmount: numeric("refund_amount", { precision: 12, scale: 2 }),
    refundedAt:  timestamp("refunded_at", { withTimezone: true }),
    // 0022: refund calculation (owed, not sent) is separate from the host's
    // report that money was sent. Citiviser never marks a refund as executed.
    refundDueAmount:       numeric("refund_due_amount", { precision: 12, scale: 2 }),
    refundDueReason:       text("refund_due_reason"),
    refundDueCalculatedAt: timestamp("refund_due_calculated_at", { withTimezone: true }),
    refundReportedAmount:  numeric("refund_reported_amount", { precision: 12, scale: 2 }),
    refundReportedAt:      timestamp("refund_reported_at", { withTimezone: true }),
    refundReportedByUid:   text("refund_reported_by_uid").references(() => users.id, { onDelete: "set null" }),
    // Optional host note, at most 200 characters. Application code refuses
    // personal and payment data in it (lib/refundNote.ts).
    refundReportedNote:    text("refund_reported_note"),

    // Audit
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt:  timestamp("deleted_at", { withTimezone: true }),
    schemaVersion: integer("schema_version").notNull().default(2),
  },
  (t) => ({
    ownerIdx:    index("bookings_owner_idx").on(t.ownerUid, t.status, t.eventDate),
    guestIdx:    index("bookings_guest_idx").on(t.guestUid, t.status, t.eventDate.desc()),
    conflictIdx: index("bookings_conflict_idx").on(t.venueId, t.eventDate, t.status),
    leadIdx:     index("bookings_lead_idx").on(t.leadId).where(sql`${t.leadId} IS NOT NULL`),
    // 0019: one active booking per venue/date, and one active booking per lead.
    activeDateUnique: uniqueIndex("bookings_active_date_unique")
      .on(t.venueId, t.eventDate)
      .where(sql`${t.status} IN ('slot_locked', 'utr_submitted', 'confirmed') AND ${t.deletedAt} IS NULL`),
    activeLeadUnique: uniqueIndex("bookings_active_lead_unique")
      .on(t.leadId)
      .where(sql`${t.leadId} IS NOT NULL AND ${t.status} IN ('slot_locked', 'utr_submitted', 'confirmed') AND ${t.deletedAt} IS NULL`),
    // 0020: candidate scan for the verification-timeout sweep.
    unverifiedSweepIdx: index("bookings_unverified_sweep_idx")
      .on(t.utrSubmittedAt)
      .where(sql`${t.status} = 'utr_submitted' AND ${t.deletedAt} IS NULL`),
  })
);

export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;
