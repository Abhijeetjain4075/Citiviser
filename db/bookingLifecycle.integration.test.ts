// db/bookingLifecycle.integration.test.ts — real PostgreSQL tests for the
// completed/refunded states, the ownership-change resolution and inquiry
// idempotency.
//
// Runs only when DATABASE_URL points to a disposable, migrated database. CI
// runs it after `db:bootstrap` + `db:migrate` on PostgreSQL 16 and 17.

import { afterAll, describe, expect, it } from "vitest";
import { getSql } from "./pool";
import {
  completeBooking,
  reassignBookingOwner,
  reportBookingRefund,
} from "./repo/bookings";

const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;
const createdVenues: string[] = [];
const createdUsers: string[] = [];

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function seed(options: {
  status?: "utr_submitted" | "confirmed" | "cancelled" | "completed" | "refunded";
  utrVerified?: boolean;
  eventDate?: string;
  utr?: string | null;
  refundDue?: number;
} = {}) {
  const s = sql!;
  const hostId = id("host");
  const guestId = id("guest");
  const venueId = id("venue");
  const leadId = id("lead");
  const bookingId = id("book");
  const eventDate = options.eventDate ?? "2020-01-01";
  const utr = options.utr === undefined ? id("R").toUpperCase().replace(/[^A-Z0-9]/g, "").padEnd(12, "0").slice(0, 12) : options.utr;
  const status = options.status ?? "utr_submitted";
  const verified = options.utrVerified ?? status === "confirmed";

  await s`INSERT INTO users (id, name, email, role, is_host, email_verified)
          VALUES (${hostId}, 'Lifecycle Host', ${`${hostId}@example.test`}, 'host', true, true)`;
  await s`INSERT INTO users (id, name, email, role, email_verified)
          VALUES (${guestId}, 'Lifecycle Guest', ${`${guestId}@example.test`}, 'customer', true)`;
  await s`INSERT INTO venues (
            id, listing_type, property_name, property_type, slug, price,
            city, cover_image, owner_uid, owner_name, owner_phone,
            owner_email, host_upi_id, status
          ) VALUES (
            ${venueId}, 'Venue', 'Lifecycle Venue', 'Banquet Hall', ${venueId}, '100000',
            'Noida', 'https://res.cloudinary.com/demo/image/upload/v1/life.jpg',
            ${hostId}, 'Lifecycle Host', '9876543210', ${`${hostId}@example.test`},
            'host@upi', 'published'
          )`;
  await s`INSERT INTO leads (
            id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
            guest_phone, event_date, guest_count, event_type, time_slot,
            host_quote_amount, quote_unit, status, expires_at
          ) VALUES (
            ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Lifecycle Guest',
            ${`${guestId}@example.test`}, '9876543210', ${eventDate}, 100,
            'Wedding', 'TBD', '100000', 'event', 'pending_utr', now() + interval '1 day'
          )`;
  await s`INSERT INTO bookings (
            id, venue_id, venue_name, lead_id, owner_uid, owner_email,
            host_name, host_phone, host_upi_id, guest_uid, guest_name,
            guest_email, guest_phone, event_date, time_slot, guest_count,
            event_type, total_amount, advance_percentage, advance_amount,
            balance_amount, platform_fee, utr, utr_submitted_at, utr_verified,
            status
          ) VALUES (
            ${bookingId}, ${venueId}, 'Lifecycle Venue', ${leadId}, ${hostId},
            ${`${hostId}@example.test`}, 'Lifecycle Host', '9876543210', 'host@upi',
            ${guestId}, 'Lifecycle Guest', ${`${guestId}@example.test`},
            '9876543210', ${eventDate}, 'TBD', 100, 'Wedding', '100000', 20,
            '20000', '80000', 0, ${utr}, now(), ${verified}, ${status}
          )`;
  if (options.refundDue != null) {
    await s`UPDATE bookings
               SET refund_due_amount = ${String(options.refundDue)},
                   refund_due_reason = 'guest_cancel_50',
                   refund_due_calculated_at = now()
             WHERE id = ${bookingId}`;
  }
  if (utr) {
    await s`INSERT INTO utr_ledger (utr, booking_id, lead_id, guest_uid, status)
            VALUES (${utr}, ${bookingId}, ${leadId}, ${guestId}, 'held')`;
  }

  createdVenues.push(venueId);
  createdUsers.push(hostId, guestId);
  return { hostId, guestId, venueId, leadId, bookingId, eventDate, utr };
}

afterAll(async () => {
  if (!sql) return;
  for (const venueId of createdVenues) {
    await sql`DELETE FROM audit_log WHERE target_id IN (
      SELECT id FROM bookings WHERE venue_id = ${venueId}
    )`;
    await sql`DELETE FROM notifications WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM utr_ledger WHERE booking_id IN (
      SELECT id FROM bookings WHERE venue_id = ${venueId}
    )`;
    await sql`DELETE FROM bookings WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM leads WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM venues WHERE id = ${venueId}`;
  }
  for (const userId of createdUsers) {
    await sql`DELETE FROM users WHERE id = ${userId}`;
  }
  await sql.end({ timeout: 5 });
});

describe.skipIf(!hasDb)("real PostgreSQL booking lifecycle", () => {
  it("completes a confirmed paid booking after the event, exactly once", async () => {
    const ids = await seed({ status: "confirmed", eventDate: "2020-01-01" });

    const first = await completeBooking(ids.bookingId, { reason: "event ended" });
    expect(first.idempotent).toBe(false);

    const stored = await sql!`SELECT status, completed_at FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].status).toBe("completed");
    expect(stored[0].completed_at).not.toBeNull();

    const second = await completeBooking(ids.bookingId, { reason: "retry" });
    expect(second.idempotent).toBe(true);

    const audits = await sql!`SELECT count(*)::int AS count FROM audit_log
                              WHERE action = 'booking.complete' AND target_id = ${ids.bookingId}`;
    expect(audits[0].count).toBe(1);
  });

  it("refuses completion before the event ends or without host verification", async () => {
    const future = await seed({ status: "confirmed", eventDate: "2099-06-01" });
    await expect(completeBooking(future.bookingId)).rejects.toThrow(/not ended yet/i);

    const unverified = await seed({ status: "confirmed", utrVerified: false, eventDate: "2020-01-01" });
    await expect(completeBooking(unverified.bookingId)).rejects.toThrow(/verified/i);
  });

  it("records only the host's report of a refund and leaves the status cancelled", async () => {
    const ids = await seed({ status: "cancelled", utrVerified: true, refundDue: 5000 });

    await reportBookingRefund(ids.bookingId, 5000, {
      actor: { uid: ids.hostId, email: `${ids.hostId}@example.test` },
      reason: "host sent the refund in their UPI app",
      note: "UPI ref ending 1234",
    });
    const stored = await sql!`SELECT status, refund_due_amount, refund_reported_amount,
                                     refund_reported_at, refund_reported_by_uid, refund_reported_note
                                FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].status).toBe("cancelled");
    expect(Number(stored[0].refund_due_amount)).toBe(5000);
    expect(Number(stored[0].refund_reported_amount)).toBe(5000);
    expect(stored[0].refund_reported_at).not.toBeNull();
    expect(stored[0].refund_reported_by_uid).toBe(ids.hostId);
    expect(stored[0].refund_reported_note).toBe("UPI ref ending 1234");

    const retry = await reportBookingRefund(ids.bookingId, 5000, {
      actor: { uid: ids.hostId },
      reason: "retry",
      note: "UPI ref ending 1234",
    });
    expect(retry.idempotent).toBe(true);
    await expect(reportBookingRefund(ids.bookingId, 6000, { actor: { uid: ids.hostId }, reason: "changed" }))
      .rejects.toThrow(/different refund report/i);

    const audits = await sql!`SELECT count(*)::int AS count FROM audit_log
                              WHERE action = 'booking.refund_reported' AND target_id = ${ids.bookingId}`;
    expect(audits[0].count).toBe(1);
  });

  it("keeps a refund due with no report when the host has not sent it", async () => {
    const ids = await seed({ status: "cancelled", utrVerified: true, refundDue: 5000 });

    const stored = await sql!`SELECT refund_due_amount, refund_reported_amount, refund_reported_at
                                FROM bookings WHERE id = ${ids.bookingId}`;
    expect(Number(stored[0].refund_due_amount)).toBe(5000);
    expect(stored[0].refund_reported_amount).toBeNull();
    expect(stored[0].refund_reported_at).toBeNull();
  });

  it("accepts a partial refund report without changing the due amount", async () => {
    const ids = await seed({ status: "cancelled", utrVerified: true, refundDue: 5000 });

    await reportBookingRefund(ids.bookingId, 2000, {
      actor: { uid: ids.hostId },
      reason: "partial refund agreed with guest",
      note: "rest pending",
    });

    const stored = await sql!`SELECT refund_due_amount, refund_reported_amount FROM bookings WHERE id = ${ids.bookingId}`;
    expect(Number(stored[0].refund_due_amount)).toBe(5000);
    expect(Number(stored[0].refund_reported_amount)).toBe(2000);
  });

  it("refuses a refund report from an administrator, an unpaid booking, or above the advance", async () => {
    const active = await seed({ status: "confirmed" });
    await expect(reportBookingRefund(active.bookingId, 100, { actor: { uid: active.hostId }, reason: "not cancelled" }))
      .rejects.toThrow(/cancelled booking/i);

    const unpaid = await seed({ status: "cancelled", utrVerified: false });
    await expect(reportBookingRefund(unpaid.bookingId, 100, { actor: { uid: unpaid.hostId }, reason: "no payment" }))
      .rejects.toThrow(/verified/i);

    const paid = await seed({ status: "cancelled", utrVerified: true });
    await expect(reportBookingRefund(paid.bookingId, 100, { actor: { uid: "admin-uid" }, reason: "admin tries" }))
      .rejects.toThrow(/only the host/i);
    await expect(reportBookingRefund(paid.bookingId, 20000.01, { actor: { uid: paid.hostId }, reason: "too much" }))
      .rejects.toThrow(/exceed/i);
  });

  it("moves an active booking to the live venue owner and stamps the lead", async () => {
    const ids = await seed({ status: "utr_submitted" });
    const newOwner = id("host");
    await sql!`INSERT INTO users (id, name, email, role, is_host, email_verified)
               VALUES (${newOwner}, 'New Owner', ${`${newOwner}@example.test`}, 'host', true, true)`;
    createdUsers.push(newOwner);
    await sql!`UPDATE venues
               SET owner_uid = ${newOwner}, owner_email = ${`${newOwner}@example.test`},
                   owner_name = 'New Owner', owner_phone = '9800000000',
                   host_upi_id = 'newowner@upi'
               WHERE id = ${ids.venueId}`;

    await reassignBookingOwner(ids.bookingId, { reason: "claim approved, new owner holds the advance" });

    const booking = await sql!`SELECT owner_uid, host_upi_id, utr_verified FROM bookings WHERE id = ${ids.bookingId}`;
    const lead = await sql!`SELECT owner_uid FROM leads WHERE id = ${ids.leadId}`;
    expect(booking[0].owner_uid).toBe(newOwner);
    expect(booking[0].host_upi_id).toBe("newowner@upi");
    expect(booking[0].utr_verified).toBe(false);
    expect(lead[0].owner_uid).toBe(newOwner);
  });

  it("refuses reassignment when ownership did not change or the booking is not active", async () => {
    const unchanged = await seed({ status: "utr_submitted" });
    await expect(reassignBookingOwner(unchanged.bookingId, { reason: "no change" }))
      .rejects.toThrow(/has not changed/i);

    const cancelled = await seed({ status: "cancelled", utrVerified: true });
    const otherOwner = id("host");
    await sql!`INSERT INTO users (id, name, email, role, is_host, email_verified)
               VALUES (${otherOwner}, 'Other Owner', ${`${otherOwner}@example.test`}, 'host', true, true)`;
    createdUsers.push(otherOwner);
    await sql!`UPDATE venues SET owner_uid = ${otherOwner} WHERE id = ${cancelled.venueId}`;
    await expect(reassignBookingOwner(cancelled.bookingId, { reason: "not active" }))
      .rejects.toThrow(/active booking/i);
  });

  it("enforces inquiry idempotency at the database level", async () => {
    const ids = await seed({ status: "utr_submitted" });
    const key = id("idem");
    await sql!`UPDATE leads SET idempotency_key = ${key} WHERE id = ${ids.leadId}`;

    const duplicateLead = id("lead");
    await expect(sql!`INSERT INTO leads (
      id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
      event_date, guest_count, event_type, status, idempotency_key
    ) VALUES (
      ${duplicateLead}, ${ids.venueId}, ${ids.hostId}, ${ids.guestId},
      'Duplicate', 'duplicate@example.test', '9876543210', '2099-01-01', 50,
      'Wedding', 'new', ${key}
    )`).rejects.toThrow();
  });
});
