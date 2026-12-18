import { afterAll, describe, expect, it } from "vitest";
import { getSql } from "./pool";
import { hardDeleteBooking, updateBookingAmount, updateBookingStatus } from "./repo/bookings";
import { hardDeleteVenue } from "./repo/venues";

/**
 * Real PostgreSQL concurrency/integrity experiments (F-041/F-042/F-044/F-045/
 * F-046). Runs only when DATABASE_URL points to an isolated test database that
 * has db:bootstrap + db:migrate applied; skipped in the unit-only local run.
 */
const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function utrFor(seed: string): string {
  return `U${seed.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}0000`.slice(0, 12);
}

async function seedBookingScenario(tag: string) {
  const s = sql!;
  const hostId = uid("host");
  const guestId = uid("guest");
  const venueId = uid("venue");
  const leadId = uid("lead");
  const bookingId = uid("book");
  const utr = utrFor(uid(tag));

  await s`INSERT INTO users (id, name, email, role, is_host, email_verified) VALUES (${hostId}, 'Host', ${`${hostId}@example.test`}, 'host', true, true)`;
  await s`INSERT INTO users (id, name, email, role, email_verified) VALUES (${guestId}, 'Guest', ${`${guestId}@example.test`}, 'customer', true)`;
  await s`INSERT INTO venues (id, property_name, property_type, slug, price, owner_uid, owner_email, status) VALUES (${venueId}, 'Test Venue', 'Banquet Hall', ${venueId}, '10000', ${hostId}, ${`${hostId}@example.test`}, 'published')`;
  await s`INSERT INTO leads (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone, event_date, guest_count, event_type, status) VALUES (${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Guest', 'guest@example.test', '9876543210', '2099-06-01', 50, 'Wedding', 'pending_utr')`;
  await s`INSERT INTO bookings (id, venue_id, venue_name, lead_id, owner_uid, owner_email, host_upi_id, guest_uid, guest_name, guest_email, guest_phone, event_date, time_slot, guest_count, event_type, total_amount, advance_percentage, advance_amount, balance_amount, platform_fee, utr, utr_submitted_at, status) VALUES (${bookingId}, ${venueId}, 'Test Venue', ${leadId}, ${hostId}, ${`${hostId}@example.test`}, 'host@upi', ${guestId}, 'Guest', 'guest@example.test', '9876543210', '2099-06-01', '18:00', 50, 'Wedding', '10000', 20, '2000', '8000', 0, ${utr}, now(), 'utr_submitted')`;
  await s`INSERT INTO utr_ledger (utr, booking_id, lead_id, guest_uid, status) VALUES (${utr}, ${bookingId}, ${leadId}, ${guestId}, 'held')`;
  return { hostId, guestId, venueId, leadId, bookingId, utr };
}

afterAll(async () => {
  if (sql) await sql.end({ timeout: 5 });
});

describe.skipIf(!hasDb)("real PostgreSQL booking/venue integrity experiments", () => {
  it("serializes admin archive vs cancel with one lock order and no deadlock (F-041/F-044/F-045)", async () => {
    const s = sql!;
    for (let round = 0; round < 8; round++) {
      const ids = await seedBookingScenario(`race${round}`);
      const results = await Promise.allSettled([
        hardDeleteBooking(ids.bookingId, { actor: { uid: "admin-1" }, reason: "race archive" }),
        updateBookingStatus(ids.bookingId, "cancelled", {
          actor: { uid: "admin-1", email: "admin@example.test" },
          reason: "race cancel",
        }),
      ]);

      for (const result of results) {
        if (result.status === "rejected") {
          const err = result.reason as { code?: string; name?: string };
          expect(err.code).not.toBe("40P01"); // no deadlock
          expect(err.name).toBe("BookingPolicyError");
        }
      }

      const [booking] = await s`SELECT status, deleted_at, utr_verified FROM bookings WHERE id = ${ids.bookingId}`;
      const [lead] = await s`SELECT status FROM leads WHERE id = ${ids.leadId}`;
      const [ledger] = await s`SELECT status FROM utr_ledger WHERE utr = ${ids.utr}`;
      expect(booking.deleted_at).not.toBeNull();
      expect(["utr_submitted", "cancelled"]).toContain(booking.status);
      // Archive preserves payment evidence untouched (held); cancel burns the
      // unverified UTR (rejected). Neither outcome deletes the ledger row.
      expect(["held", "rejected"]).toContain(ledger.status);
      expect(["cancelled", "archived"]).toContain(lead.status);
    }
  });

  it("archives a venue with lead history and preserves the lead row (F-042)", async () => {
    const s = sql!;
    const ids = await seedBookingScenario("venue");
    await hardDeleteVenue(ids.venueId, { actor: { uid: "admin-1" }, reason: "archive venue test" });

    const [venue] = await s`SELECT status, deleted_at, verified FROM venues WHERE id = ${ids.venueId}`;
    const [lead] = await s`SELECT id FROM leads WHERE id = ${ids.leadId}`;
    expect(venue.status).toBe("deleted");
    expect(venue.deleted_at).not.toBeNull();
    expect(venue.verified).toBe(false);
    expect(lead.id).toBe(ids.leadId);
  });

  it("enforces the active-slot unique index under concurrent inserts (double-booking guard)", async () => {
    const s = sql!;
    const ids = await seedBookingScenario("unique");
    const base = {
      venueId: ids.venueId,
      owner: ids.hostId,
      guest: ids.guestId,
    };
    const makeInsert = (id: string) => s`
      INSERT INTO bookings (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id, guest_uid, guest_name, guest_email, guest_phone, event_date, time_slot, guest_count, event_type, total_amount, advance_percentage, advance_amount, balance_amount, platform_fee, status)
      VALUES (${id}, ${base.venueId}, 'Test Venue', ${base.owner}, 'h@example.test', 'host@upi', ${base.guest}, 'Guest', 'g@example.test', '9876543210', '2099-07-01', '10:00', 20, 'Wedding', '5000', 20, '1000', '4000', 0, 'slot_locked')
    `;
    const results = await Promise.allSettled([makeInsert(uid("slotA")), makeInsert(uid("slotB"))]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0].reason as { code?: string }).code).toBe("23505");
  });

  it("serializes concurrent amount edits and preserves audit history (F-046/F-048)", async () => {
    const s = sql!;
    const ids = await seedBookingScenario("amount");
    // Move this booking back to a pristine slot_locked state with no UTR evidence.
    await s`DELETE FROM utr_ledger WHERE booking_id = ${ids.bookingId}`;
    await s`UPDATE bookings SET status = 'slot_locked', utr = NULL, utr_submitted_at = NULL, utr_verified = false WHERE id = ${ids.bookingId}`;

    const results = await Promise.allSettled([
      updateBookingAmount(ids.bookingId, 11000, { actor: { uid: "admin-1" }, reason: "edit A" }),
      updateBookingAmount(ids.bookingId, 12000, { actor: { uid: "admin-2" }, reason: "edit B" }),
    ]);
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);

    const [booking] = await s`SELECT total_amount, advance_amount, balance_amount FROM bookings WHERE id = ${ids.bookingId}`;
    expect(["11000.00", "12000.00"]).toContain(String(booking.total_amount));
    const audits = await s`SELECT count(*)::int AS count FROM audit_log WHERE action = 'booking.admin.amount' AND target_id = ${ids.bookingId}`;
    expect(audits[0].count).toBe(2);
  });
});
