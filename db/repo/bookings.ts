// db/repo/bookings.ts — Bookings + leads data access
import { and, desc, eq, isNull, ne, sql, inArray, type SQL } from "drizzle-orm";
import type { BookingStatus, LeadStatus } from "@/types";
import { getDb, dbAtomic } from "../client";
import { bookings, leads, venues, pipelineSaves, utrLedger } from "../schema";
import { generateId } from "@/lib/id";
import { calcBookingAmounts } from "@/lib/utils";
import {
  PLATFORM_ADVANCE_PERCENTAGE,
  eventEpochForRefund,
  indiaLocalDateTimeToEpoch,
} from "@/lib/bookingPolicy";
import {
  assertAdminBookingTransition,
  canEditBookingAmount,
  BookingPolicyError,
} from "@/lib/bookingStateMachine";
import { auditTx, type AuditActor } from "@/lib/audit";
import { checkRefundNote } from "@/lib/refundNote";

// Active statuses used by conflict checks and parent-first workflows.
const ACTIVE_BOOKING_STATUSES = ["slot_locked", "utr_submitted", "confirmed"] as const;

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

/**
 * @deprecated Legacy helper with no production callers. It updates the
 * bookings.utr column without a utr_ledger row and therefore violates the
 * ledger invariant. New flows must use submitUTR (app/actions/booking.ts),
 * which writes the booking and the ledger row in one transaction. Kept only
 * for backward-compatible imports; do not add callers.
 */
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

/**
 * Administrator booking status change. Uses the centralized state machine
 * (lib/bookingStateMachine.ts): an administrator may only cancel an active
 * booking, with a recorded reason and mandatory audit row in the same
 * transaction. Lock order: venue -> lead (when present) -> booking ->
 * utr_ledger, matching the host and guest booking workflows.
 */
export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  const reason = String(options.reason ?? "").trim();
  if (reason.length < 3) {
    throw new BookingPolicyError("A reason is required to change a booking status.");
  }
  return dbAtomic(async (tx) => {
    // Read the immutable parent pointers without locking, then apply the
    // global parent-first lock order shared with host UTR/quote flows:
    // venue -> lead (when present) -> booking -> utr_ledger.
    const pointerRows = await tx
      .select({ venueId: bookings.venueId, leadId: bookings.leadId })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (pointerRows.length === 0) {
      throw new BookingPolicyError("Booking not found.");
    }
    const pointer = pointerRows[0];

    const venueRows = await tx
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.id, pointer.venueId))
      .limit(1)
      .for("update");
    if (venueRows.length === 0) {
      throw new BookingPolicyError("Booking venue not found.");
    }

    if (pointer.leadId) {
      const leadLockRows = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, pointer.leadId))
        .limit(1)
        .for("update");
      if (leadLockRows.length === 0) {
        throw new BookingPolicyError("Booking inquiry not found.");
      }
    }

    const rows = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1)
      .for("update");
    const booking = rows[0];
    if (!booking || booking.deletedAt) {
      throw new BookingPolicyError("Booking not found.");
    }
    if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
      throw new BookingPolicyError("Booking changed during this request. Please retry.");
    }

    assertAdminBookingTransition(booking.status, status);

    const now = new Date();
    // An admin cancellation records the policy amount the host owes. It never
    // reports a refund as sent: that is the host's evidence to give.
    const paymentVerified = booking.utrVerified === true;
    await tx.update(bookings).set({
      status,
      updatedAt: now,
      refundDueAmount: paymentVerified ? Number(booking.advanceAmount).toFixed(2) : "0.00",
      refundDueReason: paymentVerified ? "admin_cancel_full" : "admin_cancel_unpaid",
      refundDueCalculatedAt: now,
    }).where(eq(bookings.id, bookingId));

    // A cancellation burns an unverified held UTR. Verified/confirmed payment
    // evidence and terminal states are never rewritten by an admin action.
    let ledgerStatus: "rejected" | null = null;
    if (status === "cancelled" && booking.utrVerified !== true) {
      const ledgerRows = await tx
        .select({ utr: utrLedger.utr })
        .from(utrLedger)
        .where(eq(utrLedger.bookingId, bookingId))
        .limit(1)
        .for("update");
      if (ledgerRows.length > 0) {
        await tx
          .update(utrLedger)
          .set({ status: "rejected", updatedAt: now })
          .where(eq(utrLedger.bookingId, bookingId));
        ledgerStatus = "rejected";
      }
    }

    if (booking.leadId) {
      // Reconcile the lead only when no other active booking remains.
      const otherActiveRows = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.leadId, booking.leadId),
          ne(bookings.id, bookingId),
          inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
          isNull(bookings.deletedAt),
        ))
        .limit(1);
      if (otherActiveRows.length === 0) {
        await tx
          .update(leads)
          .set({ status: "cancelled", updatedAt: now })
          .where(eq(leads.id, booking.leadId));
      }
    }

    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "booking.admin.status",
      target: { type: "booking", id: bookingId },
      metadata: {
        before: booking.status,
        after: status,
        reason,
        ledgerStatus,
      },
    });
  });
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

/**
 * Administrator booking value edit. Financial terms are immutable once any
 * payment evidence exists (UTR submitted, ledger row, verified receipt) or
 * once the booking left the initial slot_locked state (F-046).
 * Lock order: venue -> lead (when present) -> booking -> utr_ledger, matching
 * the host and guest booking workflows. Mandatory audit in the same
 * transaction.
 */
export async function updateBookingAmount(
  bookingId: string,
  totalAmount: number,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0 || totalAmount > 1_000_000_000) {
    throw new BookingPolicyError("Booking amount must be a positive number within the allowed range.");
  }
  if (Math.abs(totalAmount * 100 - Math.round(totalAmount * 100)) > 1e-6) {
    throw new BookingPolicyError("Booking amount can have at most two decimal places.");
  }
  const reason = String(options.reason ?? "").trim();
  if (reason.length < 3) {
    throw new BookingPolicyError("A reason is required to change a booking amount.");
  }

  return dbAtomic(async (tx) => {
    // Read the immutable parent pointers without locking, then apply the
    // global parent-first lock order shared with host UTR/quote flows:
    // venue -> lead (when present) -> booking -> utr_ledger.
    const pointerRows = await tx
      .select({ venueId: bookings.venueId, leadId: bookings.leadId })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    if (pointerRows.length === 0) {
      throw new BookingPolicyError("Booking not found.");
    }
    const pointer = pointerRows[0];

    const venueRows = await tx
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.id, pointer.venueId))
      .limit(1)
      .for("update");
    if (venueRows.length === 0) {
      throw new BookingPolicyError("Booking venue not found.");
    }

    if (pointer.leadId) {
      const leadLockRows = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, pointer.leadId))
        .limit(1)
        .for("update");
      if (leadLockRows.length === 0) {
        throw new BookingPolicyError("Booking inquiry not found.");
      }
    }

    const rows = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1)
      .for("update");
    const booking = rows[0];
    if (!booking) throw new BookingPolicyError("Booking not found.");
    if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
      throw new BookingPolicyError("Booking changed during this request. Please retry.");
    }
    if (!canEditBookingAmount(booking)) {
      throw new BookingPolicyError(
        "Booking amount can only be edited before any payment evidence is submitted.",
      );
    }
    const ledgerRows = await tx
      .select({ utr: utrLedger.utr })
      .from(utrLedger)
      .where(eq(utrLedger.bookingId, bookingId))
      .limit(1)
      .for("update");
    if (ledgerRows.length > 0) {
      throw new BookingPolicyError(
        "Booking amount can only be edited before any payment evidence is submitted.",
      );
    }

    const { advanceAmount, balanceAmount } = calcBookingAmounts(totalAmount);
    const now = new Date();
    await tx
      .update(bookings)
      .set({
        totalAmount: String(totalAmount),
        advanceAmount: String(advanceAmount),
        balanceAmount: String(balanceAmount),
        updatedAt: now,
      })
      .where(eq(bookings.id, bookingId));

    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "booking.admin.amount",
      target: { type: "booking", id: bookingId },
      metadata: {
        reason,
        before: {
          totalAmount: booking.totalAmount,
          advanceAmount: booking.advanceAmount,
          balanceAmount: booking.balanceAmount,
        },
        after: {
          totalAmount: String(totalAmount),
          advanceAmount: String(advanceAmount),
          balanceAmount: String(balanceAmount),
        },
      },
    });
  });
}

/**
 * Admin deletion is archival-first.
 *
 * - Any booking with payment history (ledger row OR legacy utr field OR
 *   verification fields) or a terminal/confirmed state is soft-deleted only:
 *   its status, verification fields and utr_ledger rows are left unchanged.
 *   Deletion must never fabricate a cancellation or payment rejection (F-044).
 * - Only a pristine slot_locked booking with no UTR evidence is physically
 *   deleted.
 * - An associated lead is reconciled in the same transaction so an archived
 *   booking never leaves a lead stuck in pending_utr (F-045). The lead is
 *   reconciled only when no other active booking remains for that lead.
 * - Lock order: venue -> lead (when present) -> booking -> utr_ledger,
 *   matching host reject/cancel/confirm.
 */
export async function hardDeleteBooking(
  id: string,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  return dbAtomic(async (tx) => {
    // Read the immutable parent pointers without locking, then apply the
    // global parent-first lock order shared with host UTR/quote flows:
    // venue -> lead (when present) -> booking -> utr_ledger.
    const pointerRows = await tx
      .select({ venueId: bookings.venueId, leadId: bookings.leadId })
      .from(bookings)
      .where(eq(bookings.id, id))
      .limit(1);
    if (pointerRows.length === 0) return;
    const pointer = pointerRows[0];

    const venueRows = await tx
      .select({ id: venues.id })
      .from(venues)
      .where(eq(venues.id, pointer.venueId))
      .limit(1)
      .for("update");
    if (venueRows.length === 0) {
      throw new BookingPolicyError("Booking venue not found.");
    }

    if (pointer.leadId) {
      const leadLockRows = await tx
        .select({ id: leads.id })
        .from(leads)
        .where(eq(leads.id, pointer.leadId))
        .limit(1)
        .for("update");
      if (leadLockRows.length === 0) {
        throw new BookingPolicyError("Booking inquiry not found.");
      }
    }

    const bookingRows = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, id))
      .limit(1)
      .for("update");
    const booking = bookingRows[0];
    if (!booking || booking.deletedAt) return;
    if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
      throw new BookingPolicyError("Booking changed during this request. Please retry.");
    }

    const ledgerRows = await tx
      .select({ utr: utrLedger.utr })
      .from(utrLedger)
      .where(eq(utrLedger.bookingId, id))
      .for("update");

    const hasPaymentHistory =
      ledgerRows.length > 0 ||
      booking.utr != null ||
      booking.utrSubmittedAt != null ||
      booking.utrVerified === true;
    // Physical deletion is allowed only for a pristine slot_locked booking with
    // no payment evidence. Every other status, including unknown/legacy ones,
    // is archived instead.
    const preserveHistory =
      hasPaymentHistory || booking.status !== "slot_locked";
    const now = new Date();

    if (preserveHistory) {
      await tx
        .update(bookings)
        .set({ deletedAt: now, updatedAt: now })
        .where(eq(bookings.id, id));
      if (booking.leadId) {
        // Reconcile the lead only when no other active booking remains.
        const otherActiveRows = await tx
          .select({ id: bookings.id })
          .from(bookings)
          .where(and(
            eq(bookings.leadId, booking.leadId),
            ne(bookings.id, id),
            inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
            isNull(bookings.deletedAt),
          ))
          .limit(1);
        if (otherActiveRows.length === 0) {
          await tx
            .update(leads)
            .set({ status: "archived", updatedAt: now })
            .where(eq(leads.id, booking.leadId));
        }
      }
      await auditTx(tx, {
        actor: options.actor ?? {},
        action: "booking.admin.archive",
        target: { type: "booking", id },
        metadata: {
          reason: options.reason ?? "Archived by administrator",
          paymentHistoryPreserved: hasPaymentHistory,
          statusPreserved: booking.status,
          ledgerRowsPreserved: ledgerRows.length,
        },
      });
      return;
    }

    // Pristine booking: safe to remove. notifications.booking_id is
    // ON DELETE SET NULL and is handled by the database.
    await tx.delete(bookings).where(eq(bookings.id, id));
    if (booking.leadId) {
      // Reconcile the lead only when no other active booking remains.
      const otherActiveRows = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(
          eq(bookings.leadId, booking.leadId),
          ne(bookings.id, id),
          inArray(bookings.status, [...ACTIVE_BOOKING_STATUSES]),
          isNull(bookings.deletedAt),
        ))
        .limit(1);
      if (otherActiveRows.length === 0) {
        await tx
          .update(leads)
          .set({ status: "quoted", updatedAt: now })
          .where(and(eq(leads.id, booking.leadId), eq(leads.status, "pending_utr")));
      }
    }
    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "booking.admin.delete",
      target: { type: "booking", id },
      metadata: {
        reason: options.reason ?? "Deleted by administrator",
        paymentHistoryPreserved: false,
      },
    });
  });
}

export async function hardDeleteLead(id: string) {
  const db = getDb();
  await db.delete(leads).where(eq(leads.id, id));
}

// ────────────────────────────────────────────────────────────────────────
// Lifecycle completion (0020)
// ────────────────────────────────────────────────────────────────────────

type BookingTx = Parameters<Parameters<typeof dbAtomic>[0]>[0];

/**
 * Lock the booking graph in the project-wide parent-first order:
 * venue → lead (when present) → booking. Every lifecycle write below uses it.
 */
async function lockBookingGraph(tx: BookingTx, bookingId: string) {
  const pointerRows = await tx
    .select({ venueId: bookings.venueId, leadId: bookings.leadId })
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1);
  if (pointerRows.length === 0) throw new BookingPolicyError("Booking not found.");
  const pointer = pointerRows[0];

  const venueRows = await tx
    .select()
    .from(venues)
    .where(eq(venues.id, pointer.venueId))
    .limit(1)
    .for("update");
  if (venueRows.length === 0) throw new BookingPolicyError("Booking venue not found.");

  if (pointer.leadId) {
    const leadRows = await tx
      .select({ id: leads.id })
      .from(leads)
      .where(eq(leads.id, pointer.leadId))
      .limit(1)
      .for("update");
    if (leadRows.length === 0) throw new BookingPolicyError("Booking inquiry not found.");
  }

  const rows = await tx
    .select()
    .from(bookings)
    .where(eq(bookings.id, bookingId))
    .limit(1)
    .for("update");
  const booking = rows[0];
  if (!booking || booking.deletedAt) throw new BookingPolicyError("Booking not found.");
  if (booking.venueId !== pointer.venueId || booking.leadId !== pointer.leadId) {
    throw new BookingPolicyError("Booking changed during this request. Please retry.");
  }
  return { booking, venue: venueRows[0] };
}

/**
 * Mark a confirmed, host-verified booking as `completed` after the event has
 * ended in India time. Repeating the call returns success without a second
 * write, so a lost response is safe to retry. The date is released because
 * `completed` is not in the active-booking uniqueness predicate.
 */
export async function completeBooking(
  bookingId: string,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  return dbAtomic(async (tx) => {
    const { booking } = await lockBookingGraph(tx, bookingId);
    if (booking.status === "completed") return { booking, idempotent: true as const };
    if (booking.status !== "confirmed") {
      throw new BookingPolicyError("Only a confirmed booking can be completed.");
    }
    if (booking.utrVerified !== true) {
      throw new BookingPolicyError("A booking can be completed only after the host verified the payment.");
    }
    // A stay ends at check-out (exclusive end of the night range); an event
    // ends on its event day. Both are evaluated on the Indian calendar.
    const eventEndMs = booking.checkoutDate
      ? indiaLocalDateTimeToEpoch(booking.checkoutDate, "00:00")
      : eventEpochForRefund(booking.eventDate, booking.timeSlot);
    if (eventEndMs === null) {
      throw new BookingPolicyError("The stay or event date could not be validated.");
    }
    const now = new Date();
    if (now.getTime() < eventEndMs) {
      throw new BookingPolicyError("The event has not ended yet.");
    }

    await tx.update(bookings)
      .set({ status: "completed", completedAt: now, updatedAt: now })
      .where(eq(bookings.id, bookingId));

    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "booking.complete",
      target: { type: "booking", id: bookingId },
      metadata: { reason: options.reason ?? "Event ended", eventDate: booking.eventDate },
    });

    return { booking, idempotent: false as const };
  });
}

/**
 * Record that the BOOKING HOST reports sending money back, off-platform.
 *
 * This is evidence of the host's report, not proof that a bank transfer
 * happened: Citiviser cannot see either bank account. Therefore:
 *   • only the booking's host may write it;
 *   • an administrator cannot mark a refund as sent;
 *   • the booking status stays `cancelled` — the app never claims `refunded`;
 *   • the policy amount (`refund_due_amount`) is never overwritten;
 *   • the reported amount may be lower than the due amount (partial refund);
 *   • the optional note is at most 200 characters and is refused if it looks
 *     like it holds personal data (email, UPI ID, long number, IFSC, secret).
 * A retry with the same amount and note is a no-op success.
 */
export async function reportBookingRefund(
  bookingId: string,
  amount: number,
  options: { actor?: AuditActor; reason: string; note?: string },
) {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new BookingPolicyError("Refund amount must be zero or a positive number.");
  }
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) {
    throw new BookingPolicyError("Refund amount can have at most two decimal places.");
  }
  const reason = String(options.reason ?? "").trim();
  if (reason.length < 3) {
    throw new BookingPolicyError("A reason is required to report a refund.");
  }
  // The note is short and must not hold personal or payment data. A refused
  // note is rejected, never truncated, so half an account number is not stored.
  const noteCheck = checkRefundNote(options.note);
  if (!noteCheck.ok) throw new BookingPolicyError(noteCheck.error);
  const note = noteCheck.note ?? "";
  const actorUid = options.actor?.uid;
  if (!actorUid) {
    throw new BookingPolicyError("Sign in as the booking host to report a refund.");
  }

  return dbAtomic(async (tx) => {
    const { booking } = await lockBookingGraph(tx, bookingId);
    if (booking.ownerUid !== actorUid) {
      throw new BookingPolicyError("Only the host of this booking can report a refund.");
    }
    if (booking.status !== "cancelled") {
      throw new BookingPolicyError("A refund can only be reported for a cancelled booking.");
    }
    if (booking.utrVerified !== true) {
      throw new BookingPolicyError("A refund can only be reported after the host verified the payment.");
    }
    if (booking.refundReportedAt && booking.refundReportedAmount != null) {
      const already = Number(booking.refundReportedAmount);
      if (Math.abs(already - amount) < 0.005 && (booking.refundReportedNote ?? "") === note) {
        return { booking, idempotent: true as const };
      }
      throw new BookingPolicyError("A different refund report is already recorded for this booking.");
    }
    if (amount > Number(booking.advanceAmount) + 0.005) {
      throw new BookingPolicyError("A reported refund cannot exceed the verified advance.");
    }

    const now = new Date();
    await tx.update(bookings)
      .set({
        refundReportedAmount: amount.toFixed(2),
        refundReportedAt: now,
        refundReportedByUid: actorUid,
        refundReportedNote: note || null,
        updatedAt: now,
      })
      .where(eq(bookings.id, bookingId));

    await auditTx(tx, {
      actor: { ...options.actor, uid: actorUid },
      action: "booking.refund_reported",
      target: { type: "booking", id: bookingId },
      metadata: {
        reason,
        reportedAmount: amount,
        policyDueAmount: booking.refundDueAmount,
        partial: booking.refundDueAmount != null && amount + 0.005 < Number(booking.refundDueAmount),
        noteLength: note.length,
      },
    });

    return { booking, idempotent: false as const };
  });
}

/**
 * Transfer an active booking to the venue's current owner after a claim changed
 * `venues.owner_uid`. Confirmation and rejection fail closed on that mismatch,
 * so support needs one auditable action: it copies the live owner and UPI
 * destination onto the booking and moves the inquiry owner with it.
 */
export async function reassignBookingOwner(
  bookingId: string,
  options: { actor?: AuditActor; reason?: string } = {},
) {
  const reason = String(options.reason ?? "").trim();
  if (reason.length < 3) {
    throw new BookingPolicyError("A reason is required to reassign a booking.");
  }

  return dbAtomic(async (tx) => {
    const { booking, venue } = await lockBookingGraph(tx, bookingId);
    if (!["utr_submitted", "confirmed"].includes(booking.status)) {
      throw new BookingPolicyError("Only an active booking with submitted payment can be reassigned.");
    }
    if (!venue.ownerUid) {
      throw new BookingPolicyError("The venue has no verified owner to reassign this booking to.");
    }
    if (venue.ownerUid === booking.ownerUid) {
      throw new BookingPolicyError("The venue owner has not changed.");
    }
    if (!venue.hostUpiId) {
      throw new BookingPolicyError("The current venue owner has no UPI destination on file.");
    }

    const now = new Date();
    await tx.update(bookings)
      .set({
        ownerUid: venue.ownerUid,
        ownerEmail: venue.ownerEmail ?? "",
        hostName: venue.ownerName,
        hostPhone: venue.ownerPhone,
        hostUpiId: venue.hostUpiId,
        updatedAt: now,
      })
      .where(eq(bookings.id, bookingId));

    if (booking.leadId) {
      await tx.update(leads).set({ ownerUid: venue.ownerUid, updatedAt: now }).where(eq(leads.id, booking.leadId));
    }

    await auditTx(tx, {
      actor: options.actor ?? {},
      action: "booking.admin.reassign_owner",
      target: { type: "booking", id: bookingId },
      metadata: {
        reason,
        previousOwnerUid: booking.ownerUid,
        newOwnerUid: venue.ownerUid,
        paymentEvidenceKept: booking.utrVerified === true,
      },
    });

    return { booking, idempotent: false as const };
  });
}
