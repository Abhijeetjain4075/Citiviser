// db/bookingExpiry.integration.test.ts — real PostgreSQL tests for the
// time-based sweeps in lib/bookingExpiry.ts.
//
// The important properties are:
//   • a stale quote becomes `expired` and a fresh one does not;
//   • an unverified UTR booking releases its date after the window;
//   • the UTR stays burned (ledger row `rejected`);
//   • two concurrent sweeps cancel a booking exactly once.
//
// Runs only when DATABASE_URL points to a disposable, migrated database.

import { afterAll, describe, expect, it } from "vitest";
import { getSql } from "./pool";
import { expireStaleQuotes, expireStaleUtrBookings } from "@/lib/bookingExpiry";

const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;
const createdVenues: string[] = [];
const createdUsers: string[] = [];

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

async function seedVenueAndPeople() {
  const s = sql!;
  const hostId = id("host");
  const guestId = id("guest");
  const venueId = id("venue");
  await s`INSERT INTO users (id, name, email, role, is_host, email_verified)
          VALUES (${hostId}, 'Expiry Host', ${`${hostId}@example.test`}, 'host', true, true)`;
  await s`INSERT INTO users (id, name, email, role, email_verified)
          VALUES (${guestId}, 'Expiry Guest', ${`${guestId}@example.test`}, 'customer', true)`;
  await s`INSERT INTO venues (
            id, listing_type, property_name, property_type, slug, price, city,
            cover_image, owner_uid, owner_name, owner_phone, owner_email,
            host_upi_id, status
          ) VALUES (
            ${venueId}, 'Venue', 'Expiry Venue', 'Banquet Hall', ${venueId}, '100000',
            'Noida', 'https://res.cloudinary.com/demo/image/upload/v1/exp.jpg',
            ${hostId}, 'Expiry Host', '9876543210', ${`${hostId}@example.test`},
            'host@upi', 'published'
          )`;
  createdVenues.push(venueId);
  createdUsers.push(hostId, guestId);
  return { hostId, guestId, venueId };
}

async function seedLead(venueId: string, hostId: string, guestId: string, options: {
  status: string;
  expiresAt: string | null;
  eventDate?: string;
}) {
  const leadId = id("lead");
  const eventDate = options.eventDate ?? "2099-06-01";
  await sql!`INSERT INTO leads (
               id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
               guest_phone, event_date, guest_count, event_type, time_slot,
               host_quote_amount, quote_unit, status, expires_at
             ) VALUES (
               ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Expiry Guest',
               'expiry@example.test', '9876543210', ${eventDate}, 100, 'Wedding',
               'TBD', '100000', 'event', ${options.status}, ${options.expiresAt}::timestamptz
             )`;
  return leadId;
}

async function seedBooking(
  venueId: string,
  hostId: string,
  guestId: string,
  leadId: string,
  options: { status: string; utrSubmittedAt: string | null; eventDate?: string },
) {
  const bookingId = id("book");
  const reference = `R${id("").replace(/[^a-z0-9]/g, "").toUpperCase().padEnd(11, "0").slice(0, 11)}`;
  const eventDate = options.eventDate ?? "2099-06-01";
  await sql!`INSERT INTO bookings (
               id, venue_id, venue_name, lead_id, owner_uid, owner_email,
               host_name, host_phone, host_upi_id, guest_uid, guest_name,
               guest_email, guest_phone, event_date, time_slot, guest_count,
               event_type, total_amount, advance_percentage, advance_amount,
               balance_amount, platform_fee, utr, utr_submitted_at, status
             ) VALUES (
               ${bookingId}, ${venueId}, 'Expiry Venue', ${leadId}, ${hostId},
               ${`${hostId}@example.test`}, 'Expiry Host', '9876543210', 'host@upi',
               ${guestId}, 'Expiry Guest', 'expiry@example.test', '9876543210',
               ${eventDate}, 'TBD', 100, 'Wedding', '100000', 20, '20000',
               '80000', 0, ${reference}, ${options.utrSubmittedAt}::timestamptz,
               ${options.status}
             )`;
  await sql!`INSERT INTO utr_ledger (utr, booking_id, lead_id, guest_uid, status)
             VALUES (${reference}, ${bookingId}, ${leadId}, ${guestId}, 'held')`;
  return { bookingId, reference };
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

describe.skipIf(!hasDb)("real PostgreSQL booking expiry sweep", () => {
  it("expires only the quoted inquiries whose window ended", async () => {
    const { hostId, guestId, venueId } = await seedVenueAndPeople();
    const staleLead = await seedLead(venueId, hostId, guestId, {
      status: "quoted",
      expiresAt: "2020-01-01T00:00:00Z",
    });
    const freshLead = await seedLead(venueId, hostId, guestId, {
      status: "quoted",
      expiresAt: "2099-01-01T00:00:00Z",
    });
    const noExpiryLead = await seedLead(venueId, hostId, guestId, {
      status: "quoted",
      expiresAt: null,
    });

    const expired = await expireStaleQuotes();
    expect(expired).toBeGreaterThanOrEqual(1);

    const rows = await sql!`SELECT id, status FROM leads WHERE id IN (${staleLead}, ${freshLead}, ${noExpiryLead})`;
    const byId = new Map(rows.map((row) => [row.id, row.status]));
    expect(byId.get(staleLead)).toBe("expired");
    expect(byId.get(freshLead)).toBe("quoted");
    expect(byId.get(noExpiryLead)).toBe("expired");
  });

  it("releases the date and burns the UTR when the host misses the window", async () => {
    const { hostId, guestId, venueId } = await seedVenueAndPeople();
    const leadId = await seedLead(venueId, hostId, guestId, {
      status: "pending_utr",
      expiresAt: "2020-01-01T00:00:00Z",
      eventDate: "2099-06-01",
    });
    const { bookingId, reference } = await seedBooking(venueId, hostId, guestId, leadId, {
      status: "utr_submitted",
      utrSubmittedAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString(),
      eventDate: "2099-06-01",
    });

    const expired = await expireStaleUtrBookings();
    expect(expired).toBeGreaterThanOrEqual(1);

    const booking = await sql!`SELECT status, cancelled_by, utr_verified, utr_rejected_reason
                               FROM bookings WHERE id = ${bookingId}`;
    const ledger = await sql!`SELECT status FROM utr_ledger WHERE utr = ${reference}`;
    const lead = await sql!`SELECT status FROM leads WHERE id = ${leadId}`;
    expect(booking[0].status).toBe("cancelled");
    expect(booking[0].cancelled_by).toBe("system");
    expect(booking[0].utr_verified).toBe(false);
    expect(booking[0].utr_rejected_reason).toMatch(/verification window expired/i);
    expect(ledger[0].status).toBe("rejected");
    expect(lead[0].status).toBe("expired");

    const audits = await sql!`SELECT count(*)::int AS count FROM audit_log
                              WHERE action = 'booking.expire' AND target_id = ${bookingId}`;
    expect(audits[0].count).toBe(1);

    // Replaying the sweep changes nothing.
    await expireStaleUtrBookings();
    const again = await sql!`SELECT count(*)::int AS count FROM audit_log
                             WHERE action = 'booking.expire' AND target_id = ${bookingId}`;
    expect(again[0].count).toBe(1);
  });

  it("keeps a fresh submission and a confirmed booking", async () => {
    const { hostId, guestId, venueId } = await seedVenueAndPeople();
    const freshLead = await seedLead(venueId, hostId, guestId, {
      status: "pending_utr",
      expiresAt: "2099-01-01T00:00:00Z",
      eventDate: "2099-06-01",
    });
    const fresh = await seedBooking(venueId, hostId, guestId, freshLead, {
      status: "utr_submitted",
      utrSubmittedAt: new Date().toISOString(),
      eventDate: "2099-06-01",
    });

    const second = await seedVenueAndPeople();
    const confirmedLead = await seedLead(second.venueId, second.hostId, second.guestId, {
      status: "accepted",
      expiresAt: null,
      eventDate: "2099-06-02",
    });
    const confirmed = await seedBooking(second.venueId, second.hostId, second.guestId, confirmedLead, {
      status: "confirmed",
      utrSubmittedAt: new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
      eventDate: "2099-06-02",
    });

    await expireStaleUtrBookings();

    const rows = await sql!`SELECT id, status FROM bookings WHERE id IN (${fresh.bookingId}, ${confirmed.bookingId})`;
    const byId = new Map(rows.map((row) => [row.id, row.status]));
    expect(byId.get(fresh.bookingId)).toBe("utr_submitted");
    expect(byId.get(confirmed.bookingId)).toBe("confirmed");
  });

  it("expires a booking when its event date has started, even if the window is open", async () => {
    const { hostId, guestId, venueId } = await seedVenueAndPeople();
    const leadId = await seedLead(venueId, hostId, guestId, {
      status: "pending_utr",
      expiresAt: null,
      eventDate: "2020-01-01",
    });
    const { bookingId } = await seedBooking(venueId, hostId, guestId, leadId, {
      status: "utr_submitted",
      utrSubmittedAt: new Date().toISOString(),
      eventDate: "2020-01-01",
    });

    await expireStaleUtrBookings();
    const booking = await sql!`SELECT status FROM bookings WHERE id = ${bookingId}`;
    expect(booking[0].status).toBe("cancelled");
  });

  it("cancels a booking exactly once when two sweeps race", async () => {
    const rounds = 10;
    const outcomes: string[] = [];

    for (let round = 0; round < rounds; round++) {
      const { hostId, guestId, venueId } = await seedVenueAndPeople();
      const leadId = await seedLead(venueId, hostId, guestId, {
        status: "pending_utr",
        expiresAt: null,
        eventDate: `2099-07-${String((round % 20) + 1).padStart(2, "0")}`,
      });
      const { bookingId } = await seedBooking(venueId, hostId, guestId, leadId, {
        status: "utr_submitted",
        utrSubmittedAt: new Date(Date.now() - 50 * 60 * 60 * 1000).toISOString(),
        eventDate: `2099-07-${String((round % 20) + 1).padStart(2, "0")}`,
      });

      await Promise.all([expireStaleUtrBookings(), expireStaleUtrBookings()]);

      const audits = await sql!`SELECT count(*)::int AS count FROM audit_log
                                WHERE action = 'booking.expire' AND target_id = ${bookingId}`;
      const booking = await sql!`SELECT status, cancelled_by FROM bookings WHERE id = ${bookingId}`;
      outcomes.push(`${audits[0].count}/${booking[0].status}`);
      expect(audits[0].count).toBe(1);
      expect(booking[0].status).toBe("cancelled");
      expect(booking[0].cancelled_by).toBe("system");
    }

    console.log(`expiry sweep race: ${rounds} iterations, outcomes=${outcomes.join(",")}`);
  });
});
