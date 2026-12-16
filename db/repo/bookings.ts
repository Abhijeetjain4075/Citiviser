// db/repo/bookings.ts — Bookings + leads data access
import { and, desc, eq, isNull, sql, inArray, type SQL } from "drizzle-orm";
import type { BookingStatus, LeadStatus } from "@/types";
import { getDb, dbAtomic } from "../client";
import { bookings, leads, venues, pipelineSaves, utrLedger } from "../schema";
import { generateId } from "@/lib/id";
import { calcBookingAmounts } from "@/lib/utils";
import { PLATFORM_ADVANCE_PERCENTAGE } from "@/lib/bookingPolicy";

// ────────────────────────────────────────────────────────────────────────
// Leads
// ────────────────────────────────────────────────────────────────────────

export interface CreateLeadInput {
  venueId:    string;
  guestUid?:  string;     // null = anonymous inquiry
  guestName:  string;
  guestEmail: string;
  guestPhone: string;
  eventDate:  string;     // YYYY-MM-DD
  guestCount: number;
  eventType:  string;
  message?:   string;
  timeSlot?:  string;
  ownerUid?:  string;
}

export async function createLead(input: CreateLeadInput) {
  const db = getDb();
  const id = generateId("lead");
  await db.insert(leads).values({
    id,
    venueId:    input.venueId,
    ownerUid:   input.ownerUid ?? null,
    guestUid:   input.guestUid ?? null,
    guestName:  input.guestName,
    guestEmail: input.guestEmail,
    guestPhone: input.guestPhone,
    eventDate:  input.eventDate,
    guestCount: input.guestCount,
    eventType:  input.eventType,
    message:    input.message ?? null,
    timeSlot:   input.timeSlot ?? null,
    status:     "new",
  });
  return id;
}

export async function getLead(id: string) {
  const db = getDb();
  const rows = await db.select().from(leads).where(eq(leads.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function listLeads(filter: { ownerUid?: string; guestUid?: string; venueId?: string; status?: LeadStatus; limit?: number } = {}) {
  const db = getDb();
  const conds: SQL[] = [isNull(leads.deletedAt)];
  if (filter.ownerUid) conds.push(eq(leads.ownerUid, filter.ownerUid));
  if (filter.guestUid) conds.push(eq(leads.guestUid, filter.guestUid));
  if (filter.venueId)  conds.push(eq(leads.venueId,  filter.venueId));
  if (filter.status)   conds.push(eq(leads.status,   filter.status));
  return db
    .select()
    .from(leads)
    .where(and(...conds))
    .orderBy(desc(leads.createdAt))
    .limit(filter.limit ?? 100);
}

// ────────────────────────────────────────────────────────────────────────
// Bookings
// ────────────────────────────────────────────────────────────────────────

export interface CreateBookingInput {
  venueId:    string;
  leadId?:    string;
  ownerUid:   string;
  ownerEmail: string;
  hostName?:  string;
  hostPhone?: string;
  hostUpiId:  string;
  guestUid:   string;
  guestName:  string;
  guestEmail: string;
  guestPhone: string;
  eventDate:  string;
  timeSlot:   string;
  guestCount: number;
  eventType:  string;
  specialRequests?: string;
  totalAmount:    number;
}

export async function createBooking(input: CreateBookingInput) {
  const db = getDb();
  const id = generateId("book");

  // Denormalized fields from venue
  const venueRows = await db
    .select({
      slug:  venues.slug,
      name:  venues.propertyName,
      city:  venues.city,
      image: venues.coverImage,
    })
    .from(venues)
    .where(eq(venues.id, input.venueId))
    .limit(1);
  const venue = venueRows[0];

  const { advanceAmount, balanceAmount } = calcBookingAmounts(input.totalAmount);

  await db.insert(bookings).values({
    id,
    venueId:    input.venueId,
    venueSlug:  venue?.slug ?? null,
    venueName:  venue?.name ?? "Unknown Venue",
    venueCity:  venue?.city ?? null,
    venueImage: venue?.image ?? null,
    leadId:     input.leadId ?? null,
    ownerUid:   input.ownerUid,
    ownerEmail: input.ownerEmail,
    hostName:   input.hostName ?? null,
    hostPhone:  input.hostPhone ?? null,
    hostUpiId:  input.hostUpiId,
    guestUid:   input.guestUid,
    guestName:  input.guestName,
    guestEmail: input.guestEmail,
    guestPhone: input.guestPhone,
    eventDate:  input.eventDate,
    timeSlot:   input.timeSlot,
    guestCount: input.guestCount,
    eventType:  input.eventType,
    specialRequests: input.specialRequests ?? null,
    totalAmount:     String(input.totalAmount),
    advancePercentage: PLATFORM_ADVANCE_PERCENTAGE,
    advanceAmount:     String(advanceAmount),
    balanceAmount:     String(balanceAmount),
    platformFee:       0,
    status: "slot_locked",
  });
  return id;
}

export async function getBooking(id: string) {
  const db = getDb();
  const rows = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function listBookings(filter: { ownerUid?: string; guestUid?: string; status?: BookingStatus; limit?: number } = {}) {
  const db = getDb();
  const conds: SQL[] = [isNull(bookings.deletedAt)];
  if (filter.ownerUid) conds.push(eq(bookings.ownerUid, filter.ownerUid));
  if (filter.guestUid) conds.push(eq(bookings.guestUid, filter.guestUid));
  if (filter.status)   conds.push(eq(bookings.status,   filter.status));
  return db
    .select()
    .from(bookings)
    .where(and(...conds))
    .orderBy(desc(bookings.createdAt))
    .limit(filter.limit ?? 100);
}

export async function checkVenueDateConflict(venueId: string, eventDate: string) {
  const db = getDb();
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.venueId, venueId),
        eq(bookings.eventDate, eventDate),
        inArray(bookings.status, ["slot_locked", "utr_submitted", "confirmed"]),
        isNull(bookings.deletedAt)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function updateBookingUTR(bookingId: string, utr: string) {
  const db = getDb();
  await db
    .update(bookings)
    .set({
      utr,
      utrSubmittedAt: new Date(),
      status: "utr_submitted",
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId));
}

export async function updateBookingStatus(bookingId: string, status: "slot_locked" | "utr_submitted" | "confirmed" | "completed" | "cancelled" | "refunded", extra: Partial<{ utrVerified: boolean; utrVerifiedAt: Date; utrRejectedReason: string }> = {}) {
  const db = getDb();
  await db
    .update(bookings)
    .set({
      status,
      ...extra,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId));
}

// NOTE: bulk re-own removed — non-atomic 3-write path superseded by atomic linkAnonLeadToRealUser (app/actions/booking.ts).
export async function getPipelineSave(key: string) {
  const db = getDb();
  // Self-healing: purge expired dedupe rows on ~1% of lookups (the table
  // has a 30-day TTL by design but had no deletion path — unbounded growth).
  if (Math.random() < 0.01) {
    db.delete(pipelineSaves)
      .where(sql`${pipelineSaves.expiresAt} < now() - interval '7 days'`)
      .catch((e) => console.warn("[pipelineSaves] cleanup failed:", e));
  }
  const rows = await db.select().from(pipelineSaves).where(eq(pipelineSaves.key, key)).limit(1);
  return rows[0] ?? null;
}

export async function upsertPipelineSave(input: { key: string; name?: string; city?: string; phone?: string; expiresAt?: Date }): Promise<void> {
  const db = getDb();
  const expiresAt = input.expiresAt ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(pipelineSaves).values({
    key:   input.key,
    name:    input.name ?? null,
    city:    input.city ?? null,
    phone:   input.phone ?? null,
    expiresAt,
  }).onConflictDoUpdate({
    target: pipelineSaves.key,
    set: {
      name:    input.name ?? null,
      city:    input.city ?? null,
      phone:   input.phone ?? null,
      expiresAt,
    },
  });
}

export async function checkDateAvailability(venueId: string, eventDate: string): Promise<boolean> {
  const db = getDb();
  const { and, eq, inArray, isNull } = await import("drizzle-orm");
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(
      eq(bookings.venueId, venueId),
      eq(bookings.eventDate, eventDate),
      inArray(bookings.status, ["slot_locked","utr_submitted","confirmed","completed"]),
      isNull(bookings.deletedAt),
    ))
    .limit(1);
  return rows.length === 0;
}

import { leads as leadsTable } from "../schema";

export async function getLeadById(id: string) {
  const db = getDb();
  const rows = await db.select().from(leadsTable).where(eq(leadsTable.id, id)).limit(1);
  return rows[0] ?? null;
}

// ── Admin helpers ────────────────────────────────────────────────────────

export async function updateBookingAmount(bookingId: string, totalAmount: number) {
  const db = getDb();
  const { advanceAmount, balanceAmount } = calcBookingAmounts(totalAmount);
  await db
    .update(bookings)
    .set({
      totalAmount: String(totalAmount),
      advanceAmount: String(advanceAmount),
      balanceAmount: String(balanceAmount),
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId));
}

export async function hardDeleteBooking(id: string) {
  // utr_ledger rows are append-only payment evidence and must never be
  // deleted. A booking with a submitted UTR is therefore soft-deleted and its
  // ledger row moved to `rejected` (burned forever). Only a booking with no
  // ledger history is physically removed, and both paths run atomically.
  return dbAtomic(async (tx) => {
    const ledgerRows = await tx
      .select({ utr: utrLedger.utr })
      .from(utrLedger)
      .where(eq(utrLedger.bookingId, id))
      .limit(1);

    if (ledgerRows.length > 0) {
      const now = new Date();
      await tx
        .update(utrLedger)
        .set({ status: "rejected", updatedAt: now })
        .where(eq(utrLedger.bookingId, id));
      await tx
        .update(bookings)
        .set({
          status: "cancelled",
          utrRejectedReason: "Booking deleted by administrator",
          deletedAt: now,
          updatedAt: now,
        })
        .where(eq(bookings.id, id));
      return;
    }

    // notifications.booking_id is ON DELETE SET NULL and is handled by the DB.
    await tx.delete(bookings).where(eq(bookings.id, id));
  });
}

export async function hardDeleteLead(id: string) {
  const db = getDb();
  await db.delete(leads).where(eq(leads.id, id));
}
