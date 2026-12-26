// db/paymentEvidence.integration.test.ts — real PostgreSQL checks for
// 0022: UTR canonicalization/replay, refund evidence constraints, the
// guest-cancellation cutoff and host-only payment confirmation.
//
// Runs only when DATABASE_URL points to a disposable, migrated database.

import { afterAll, describe, expect, it } from "vitest";
import { getSql } from "./pool";

const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;
const venueIds: string[] = [];
const userIds: string[] = [];

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function seed(options: { eventDate?: string; timeSlot?: string; status?: string; verified?: boolean } = {}) {
  const s = sql!;
  const hostId = id("host");
  const guestId = id("guest");
  const venueId = id("venue");
  const leadId = id("lead");
  const bookingId = id("book");
  const eventDate = options.eventDate ?? "2099-06-15";
  const utr = id("R").toUpperCase().replace(/[^A-Z0-9]/g, "").padEnd(12, "0").slice(0, 12);
  const status = options.status ?? "utr_submitted";

  await s`INSERT INTO users (id, supabase_uid, name, email, role, is_host, email_verified)
          VALUES (${hostId}, ${hostId}, 'Evidence Host', ${`${hostId}@example.test`}, 'host', true, true)`;
  await s`INSERT INTO users (id, supabase_uid, name, email, role, email_verified)
          VALUES (${guestId}, ${guestId}, 'Evidence Guest', ${`${guestId}@example.test`}, 'customer', true)`;
  await s`INSERT INTO venues (
            id, listing_type, property_name, property_type, slug, price,
            city, cover_image, owner_uid, owner_name, owner_phone,
            owner_email, host_upi_id, status
          ) VALUES (
            ${venueId}, 'Venue', 'Evidence Venue', 'Banquet Hall', ${venueId}, '100000',
            'Noida', 'https://res.cloudinary.com/demo/image/upload/v1/e.jpg',
            ${hostId}, 'Evidence Host', '9876543210', ${`${hostId}@example.test`},
            'host@upi', 'published'
          )`;
  await s`INSERT INTO leads (
            id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
            event_date, guest_count, event_type, time_slot, host_quote_amount,
            quote_unit, status, expires_at
          ) VALUES (
            ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Evidence Guest',
            ${`${guestId}@example.test`}, '9876543210', ${eventDate}, 50, 'Wedding',
            ${options.timeSlot ?? "TBD"}, '100000', 'event', 'pending_utr', now() + interval '1 day'
          )`;
  await s`INSERT INTO bookings (
            id, venue_id, venue_name, lead_id, owner_uid, owner_email, host_name,
            host_phone, host_upi_id, guest_uid, guest_name, guest_email, guest_phone,
            event_date, time_slot, guest_count, event_type, total_amount,
            advance_percentage, advance_amount, balance_amount, platform_fee,
            utr, utr_submitted_at, utr_verified, status
          ) VALUES (
            ${bookingId}, ${venueId}, 'Evidence Venue', ${leadId}, ${hostId},
            ${`${hostId}@example.test`}, 'Evidence Host', '9876543210', 'host@upi',
            ${guestId}, 'Evidence Guest', ${`${guestId}@example.test`}, '9876543210',
            ${eventDate}, ${options.timeSlot ?? "TBD"}, 50, 'Wedding', '100000', 20,
            '20000', '80000', 0, ${utr}, now(), ${options.verified ?? false}, ${status}
          )`;
  await s`INSERT INTO utr_ledger (utr, booking_id, lead_id, guest_uid, status)
          VALUES (${utr}, ${bookingId}, ${leadId}, ${guestId}, 'held')`;

  venueIds.push(venueId);
  userIds.push(hostId, guestId);
  return { hostId, guestId, venueId, leadId, bookingId, utr, eventDate };
}

afterAll(async () => {
  if (!sql) return;
  for (const venueId of venueIds) {
    await sql`DELETE FROM audit_log WHERE target_id IN (SELECT id FROM bookings WHERE venue_id = ${venueId})`;
    await sql`DELETE FROM notifications WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM utr_ledger WHERE booking_id IN (SELECT id FROM bookings WHERE venue_id = ${venueId})`;
    await sql`DELETE FROM bookings WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM leads WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM venues WHERE id = ${venueId}`;
  }
  for (const userId of userIds) await sql`DELETE FROM users WHERE id = ${userId}`;
  await sql.end({ timeout: 5 });
});

describe.skipIf(!hasDb)("payment evidence and refund state (PostgreSQL)", () => {
  it("canonicalizes a UTR at write time and refuses a case variant replay", async () => {
    const ids = await seed();
    await sql!`UPDATE utr_ledger SET utr = ${ids.utr.toLowerCase()} WHERE utr = ${ids.utr}`;
    const stored = await sql!`SELECT utr FROM utr_ledger WHERE booking_id = ${ids.bookingId}`;
    expect(stored[0].utr).toBe(ids.utr);

    await expect(sql!`INSERT INTO utr_ledger (utr, booking_id, guest_uid)
      VALUES (${ids.utr.toLowerCase()}, ${ids.bookingId}, ${ids.guestId})`).rejects.toThrow();
  });

  it("refuses a refund report without a time or above the advance", async () => {
    const ids = await seed({ status: "cancelled", eventDate: "2020-01-01" });

    await expect(sql!`UPDATE bookings SET refund_reported_amount = 1000 WHERE id = ${ids.bookingId}`)
      .rejects.toThrow(/bookings_refund_reported_valid/);

    await expect(sql!`UPDATE bookings
      SET refund_reported_amount = 1000, refund_reported_at = now()
      WHERE id = ${ids.bookingId}`).resolves.toBeDefined();

    const paid = await seed({ status: "cancelled", eventDate: "2020-01-01" });
    await expect(sql!`UPDATE bookings
      SET refund_reported_amount = 20000.01, refund_reported_at = now()
      WHERE id = ${paid.bookingId}`).rejects.toThrow(/bookings_refund_reported_valid/);
  });

  it("caps the host refund note at 200 characters", async () => {
    const ids = await seed({ status: "cancelled", eventDate: "2020-01-01" });

    await expect(sql!`UPDATE bookings
      SET refund_reported_amount = 1000, refund_reported_at = now(),
          refund_reported_note = ${'a'.repeat(201)}
      WHERE id = ${ids.bookingId}`).rejects.toThrow(/bookings_refund_reported_valid/);

    await expect(sql!`UPDATE bookings
      SET refund_reported_amount = 1000, refund_reported_at = now(),
          refund_reported_note = ${'a'.repeat(200)}
      WHERE id = ${ids.bookingId}`).resolves.toBeDefined();
  });

  it("refuses a policy refund due above the advance", async () => {
    const ids = await seed({ status: "cancelled", eventDate: "2020-01-01" });
    await expect(sql!`UPDATE bookings
      SET refund_due_amount = 20000.01, refund_due_reason = 'guest_cancel_50'
      WHERE id = ${ids.bookingId}`).rejects.toThrow(/bookings_refund_due_valid/);
  });

  it("records a guest cancellation as a due amount with no refund report", async () => {
    const ids = await seed();

    const result = await sql!`SELECT public.mcp_cancel_booking(
      ${ids.guestId}, ${`${ids.guestId}@example.test`}, ${ids.bookingId}, 'plans changed'
    ) AS body`;

    expect(result[0].body.ok).toBe(true);
    expect(result[0].body.refundReported).toBe(false);
    const stored = await sql!`SELECT status, cancelled_by, refund_due_amount, refund_due_reason,
                                     refund_reported_amount, refund_reported_at
                                FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].status).toBe("cancelled");
    expect(stored[0].cancelled_by).toBe("guest");
    expect(Number(stored[0].refund_due_amount)).toBe(0);
    expect(stored[0].refund_due_reason).toBe("guest_cancel_unpaid");
    expect(stored[0].refund_reported_amount).toBeNull();
    expect(stored[0].refund_reported_at).toBeNull();
  });

  it("refuses an AI/API cancellation after the event has started", async () => {
    const ids = await seed({ eventDate: "2020-01-01" });

    const result = await sql!`SELECT public.mcp_cancel_booking(
      ${ids.guestId}, ${`${ids.guestId}@example.test`}, ${ids.bookingId}, 'late'
    ) AS body`;

    expect(result[0].body.ok).toBe(false);
    expect(result[0].body.error).toMatch(/already started/i);
    const stored = await sql!`SELECT status FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].status).toBe("utr_submitted");
  });

  it("sets utr_verified only for the host owner", async () => {
    const ids = await seed();

    const guestTry = await sql!`SELECT public.mcp_confirm_booking(
      ${ids.guestId}, ${`${ids.guestId}@example.test`}, ${ids.bookingId}
    ) AS body`;
    expect(guestTry[0].body.ok).toBe(false);
    let stored = await sql!`SELECT utr_verified FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].utr_verified).toBe(false);

    const hostTry = await sql!`SELECT public.mcp_confirm_booking(
      ${ids.hostId}, ${`${ids.hostId}@example.test`}, ${ids.bookingId}
    ) AS body`;
    expect(hostTry[0].body.ok).toBe(true);
    stored = await sql!`SELECT utr_verified, utr_verified_at FROM bookings WHERE id = ${ids.bookingId}`;
    expect(stored[0].utr_verified).toBe(true);
    expect(stored[0].utr_verified_at).not.toBeNull();
  });
});
