// db/bookingRace.integration.test.ts — Real PostgreSQL race experiments for
// the quote-led booking journey.
//
// Runs only when DATABASE_URL points to a disposable, migrated database. CI
// runs it in the schema-replay job after `db:bootstrap` + `db:migrate`.
//
// The actions use the real dbAtomic transaction helper and the real schema.
// Only identity and notification delivery are stubbed, because those are
// outside the database invariant under test.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { getSql } from "./pool";
import { dbAtomic } from "./transaction";

const auth = vi.hoisted(() => ({ queue: [] as Array<{ uid: string; email: string; role?: string; isHost?: boolean; emailVerified?: boolean }> }));

vi.mock("@/lib/auth", () => ({
  requireAuth: async () => {
    const caller = auth.queue.shift();
    if (!caller) throw new Error("test auth queue is empty");
    return caller;
  },
}));
vi.mock("@/db/repo/notifications", () => ({
  dispatchNotification: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { confirmBooking, hostRejectBooking, submitUTR } from "@/app/actions/booking";

const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;
const createdVenues: string[] = [];

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function utr(seed: string): string {
  const body = seed.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 11);
  return `R${body.padEnd(11, "0")}`;
}

async function seed(options: {
  eventDate?: string;
  expiresAt?: Date;
  leadStatus?: string;
  venueStatus?: string;
  guestCount?: number;
} = {}) {
  const s = sql!;
  const hostId = id("host");
  const guestId = id("guest");
  const venueId = id("venue");
  const leadId = id("lead");
  const eventDate = options.eventDate ?? "2099-06-01";
  const expiresAt = (options.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000)).toISOString();

  await s`INSERT INTO users (id, name, email, role, is_host, email_verified)
          VALUES (${hostId}, 'Race Host', ${`${hostId}@example.test`}, 'host', true, true)`;
  await s`INSERT INTO users (id, name, email, role, email_verified)
          VALUES (${guestId}, 'Race Guest', ${`${guestId}@example.test`}, 'customer', true)`;
  await s`INSERT INTO venues (
            id, listing_type, property_name, property_type, slug, price,
            city, cover_image, owner_uid, owner_name, owner_phone,
            owner_email, host_upi_id, status
          ) VALUES (
            ${venueId}, 'Venue', 'Race Venue', 'Banquet Hall', ${venueId}, '100000',
            'Noida', 'https://res.cloudinary.com/demo/image/upload/v1/race.jpg',
            ${hostId}, 'Race Host', '9876543210', ${`${hostId}@example.test`},
            'host@upi', ${options.venueStatus ?? "published"}
          )`;
  await s`INSERT INTO leads (
            id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
            guest_phone, event_date, guest_count, event_type, time_slot,
            host_quote_amount, quote_unit, status, expires_at
          ) VALUES (
            ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Race Guest',
            ${`${guestId}@example.test`}, '9876543210', ${eventDate},
            ${options.guestCount ?? 100}, 'Wedding', 'TBD', '100000', 'event',
            ${options.leadStatus ?? "quoted"},
            ${expiresAt}
          )`;
  createdVenues.push(venueId);
  return { hostId, guestId, venueId, leadId, eventDate };
}

function form(leadId: string, venueId: string, reference: string): FormData {
  const data = new FormData();
  data.set("leadId", leadId);
  data.set("venueId", venueId);
  data.set("utr", reference);
  return data;
}

const guestCaller = (guestId: string) => ({
  uid: guestId,
  email: `${guestId}@example.test`,
  emailVerified: true,
  isAdmin: false,
  isHost: false,
});

const hostCaller = (hostId: string) => ({
  uid: hostId,
  email: `${hostId}@example.test`,
  emailVerified: true,
  isAdmin: false,
  isHost: true,
  role: "host",
});

afterAll(async () => {
  if (!sql) return;
  // The test database is disposable, but keep the fixtures from leaking into
  // the schema-invariant suite if both files run in one worker.
  for (const venueId of createdVenues) {
    await sql`DELETE FROM audit_log WHERE target_id IN (
      SELECT id FROM bookings WHERE venue_id = ${venueId}
    )`;
    await sql`DELETE FROM utr_ledger WHERE booking_id IN (
      SELECT id FROM bookings WHERE venue_id = ${venueId}
    )`;
    await sql`DELETE FROM bookings WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM leads WHERE venue_id = ${venueId}`;
    await sql`DELETE FROM venues WHERE id = ${venueId}`;
  }
  await sql.end({ timeout: 5 });
});

describe.skipIf(!hasDb)("real PostgreSQL booking race contract", () => {
  beforeEach(() => {
    auth.queue = [];
  });

  it("accepts exactly one payment when two guests race for the same venue and date", async () => {
    const rounds = 20;
    const outcomes: string[] = [];

    for (let round = 0; round < rounds; round++) {
      const first = await seed({ eventDate: `2099-07-${String((round % 20) + 1).padStart(2, "0")}` });
      const secondGuest = id("guest");
      const secondLead = id("lead");
      await sql!`INSERT INTO users (id, name, email, role, email_verified)
                 VALUES (${secondGuest}, 'Second Guest', ${`${secondGuest}@example.test`}, 'customer', true)`;
      await sql!`INSERT INTO leads (
                   id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
                   guest_phone, event_date, guest_count, event_type, time_slot,
                   host_quote_amount, quote_unit, status, expires_at
                 ) VALUES (
                   ${secondLead}, ${first.venueId}, ${first.hostId}, ${secondGuest},
                   'Second Guest', ${`${secondGuest}@example.test`}, '9876505678',
                   ${first.eventDate}, 120, 'Wedding', 'TBD', '100000', 'event', 'quoted', now() + interval '1 day'
                 )`;

      auth.queue = [guestCaller(first.guestId), guestCaller(secondGuest)];
      const results = await Promise.all([
        submitUTR(form(first.leadId, first.venueId, utr(`a${String(round).padStart(2, "0")}`))),
        submitUTR(form(secondLead, first.venueId, utr(`b${String(round).padStart(2, "0")}`))),
      ]);
      const accepted = results.filter((result) => result.success).length;
      const bookings = await sql!`SELECT count(*)::int AS count FROM bookings WHERE venue_id = ${first.venueId}`;
      const ledgers = await sql!`SELECT count(*)::int AS count FROM utr_ledger WHERE lead_id IN (${first.leadId}, ${secondLead})`;
      outcomes.push(`${accepted}/${bookings[0].count}/${ledgers[0].count}`);
      expect(accepted, JSON.stringify(results)).toBe(1);
      expect(bookings[0].count).toBe(1);
      expect(ledgers[0].count).toBe(1);
    }

    console.log(`same-venue-date race: ${rounds} iterations, outcomes=${outcomes.join(",")}`);
  });

  it("returns the original booking when the same checkout is submitted twice", async () => {
    const ids = await seed();
    const reference = utr("retry");

    auth.queue = [guestCaller(ids.guestId), guestCaller(ids.guestId)];
    const first = await submitUTR(form(ids.leadId, ids.venueId, reference));
    const second = await submitUTR(form(ids.leadId, ids.venueId, reference));

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    const bookings = await sql!`SELECT count(*)::int AS count FROM bookings WHERE lead_id = ${ids.leadId}`;
    const ledgers = await sql!`SELECT count(*)::int AS count FROM utr_ledger WHERE lead_id = ${ids.leadId}`;
    expect(bookings[0].count).toBe(1);
    expect(ledgers[0].count).toBe(1);
  });

  it("accepts exactly one booking when two inquiries race with the same UTR in different case", async () => {
    const rounds = 20;
    const outcomes: string[] = [];

    for (let round = 0; round < rounds; round++) {
      const first = await seed({ eventDate: `2099-08-${String((round % 20) + 1).padStart(2, "0")}` });
      const second = await seed({ eventDate: `2099-09-${String((round % 20) + 1).padStart(2, "0")}` });
      const shared = utr(`same${String(round).padStart(2, "0")}`);

      auth.queue = [guestCaller(first.guestId), guestCaller(second.guestId)];
      const results = await Promise.all([
        submitUTR(form(first.leadId, first.venueId, shared.toLowerCase())),
        submitUTR(form(second.leadId, second.venueId, ` ${shared.toUpperCase()} `)),
      ]);
      const accepted = results.filter((result) => result.success).length;
      const ledgers = await sql!`SELECT count(*)::int AS count FROM utr_ledger WHERE utr = ${shared}`;
      outcomes.push(`${accepted}/${ledgers[0].count}`);
      expect(accepted, JSON.stringify(results)).toBe(1);
      expect(ledgers[0].count).toBe(1);
    }

    console.log(`same-UTR race: ${rounds} iterations, outcomes=${outcomes.join(",")}`);
  });

  it("refuses an expired quote and records the durable expired state", async () => {
    const ids = await seed({ expiresAt: new Date(Date.now() - 60_000) });
    auth.queue = [guestCaller(ids.guestId)];

    const result = await submitUTR(form(ids.leadId, ids.venueId, utr("expired")));

    expect(result.success).toBe(false);
    const lead = await sql!`SELECT status FROM leads WHERE id = ${ids.leadId}`;
    const booking = await sql!`SELECT count(*)::int AS count FROM bookings WHERE lead_id = ${ids.leadId}`;
    expect(lead[0].status).toBe("expired");
    expect(booking[0].count).toBe(0);
  });

  it("refuses payment when the venue becomes unpublished during checkout", async () => {
    const ids = await seed({ venueStatus: "pending" });
    auth.queue = [guestCaller(ids.guestId)];

    const result = await submitUTR(form(ids.leadId, ids.venueId, utr("unpublished")));

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not currently published/i);
    const booking = await sql!`SELECT count(*)::int AS count FROM bookings WHERE lead_id = ${ids.leadId}`;
    expect(booking[0].count).toBe(0);
  });

  it("rolls back every intermediate write when the transaction fails", async () => {
    const ids = await seed();
    const bookingId = id("book");
    let failed = false;

    try {
      await dbAtomic(async (tx) => {
        await tx.execute(drizzleSql`
          INSERT INTO bookings (
            id, venue_id, venue_name, lead_id, owner_uid, owner_email,
            host_upi_id, guest_uid, guest_name, guest_email, guest_phone,
            event_date, time_slot, guest_count, event_type,
            total_amount, advance_percentage, advance_amount, balance_amount,
            platform_fee, status
          ) VALUES (
            ${bookingId}, ${ids.venueId}, 'Race Venue', ${ids.leadId},
            ${ids.hostId}, ${`${ids.hostId}@example.test`}, 'host@upi',
            ${ids.guestId}, 'Race Guest', ${`${ids.guestId}@example.test`},
            '9876543210', ${ids.eventDate}, 'TBD', 100, 'Wedding',
            '100000', 20, '20000', '80000', 0, 'utr_submitted'
          )
        `);
        throw new Error("forced failure after the first write");
      });
    } catch {
      failed = true;
    }

    expect(failed).toBe(true);
    const booking = await sql!`SELECT count(*)::int AS count FROM bookings WHERE id = ${bookingId}`;
    expect(booking[0].count).toBe(0);
  });

  it("lets only one of two conflicting host decisions commit", async () => {
    const ids = await seed();
    auth.queue = [guestCaller(ids.guestId)];
    const submitted = await submitUTR(form(ids.leadId, ids.venueId, utr("decide")));
    expect(submitted.success).toBe(true);

    const booking = await sql!`SELECT id FROM bookings WHERE lead_id = ${ids.leadId}`;
    const bookingId = booking[0].id as string;
    const confirmForm = new FormData();
    confirmForm.set("bookingId", bookingId);
    confirmForm.set("statementChecked", "true");
    const rejectForm = new FormData();
    rejectForm.set("bookingId", bookingId);
    rejectForm.set("reason", "bank statement did not show this transfer");

    auth.queue = [hostCaller(ids.hostId), hostCaller(ids.hostId)];
    const results = await Promise.all([
      confirmBooking(confirmForm),
      hostRejectBooking(rejectForm),
    ]);
    const accepted = results.filter((result) => result.success).length;

    expect(accepted).toBe(1);
    const stored = await sql!`SELECT status, utr_verified FROM bookings WHERE id = ${bookingId}`;
    const ledger = await sql!`SELECT status FROM utr_ledger WHERE booking_id = ${bookingId}`;
    expect(["confirmed", "cancelled"]).toContain(stored[0].status);
    if (stored[0].status === "confirmed") {
      expect(stored[0].utr_verified).toBe(true);
      expect(ledger[0].status).toBe("held");
    } else {
      expect(stored[0].utr_verified).toBe(false);
      expect(ledger[0].status).toBe("rejected");
    }
  });

  it("serializes a venue ownership change against inquiry creation on the venue lock", async () => {
    const ids = await seed();
    const newOwner = id("host");
    await sql!`INSERT INTO users (id, name, email, role, is_host, email_verified)
               VALUES (${newOwner}, 'Claim Winner', ${`${newOwner}@example.test`}, 'host', true, true)`;
    const inquiryId = id("lead");

    const results = await Promise.allSettled([
      dbAtomic(async (tx) => {
        await tx.execute(drizzleSql`SELECT id FROM venues WHERE id = ${ids.venueId} FOR UPDATE`);
        await new Promise((resolve) => setTimeout(resolve, 40));
        await tx.execute(drizzleSql`UPDATE venues SET owner_uid = ${newOwner} WHERE id = ${ids.venueId}`);
        return "claim";
      }),
      dbAtomic(async (tx) => {
        await tx.execute(drizzleSql`SELECT id FROM venues WHERE id = ${ids.venueId} FOR UPDATE`);
        const rows = await tx.execute(drizzleSql`SELECT owner_uid FROM venues WHERE id = ${ids.venueId}`);
        const ownerUid = (rows[0] as { owner_uid: string }).owner_uid;
        await tx.execute(drizzleSql`
          INSERT INTO leads (
            id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
            guest_phone, event_date, guest_count, event_type, status
          ) VALUES (
            ${inquiryId}, ${ids.venueId}, ${ownerUid}, ${ids.guestId},
            'Race Guest', ${`${ids.guestId}@example.test`}, '9876543210',
            '2099-10-01', 100, 'Wedding', 'new'
          )
        `);
        return ownerUid;
      }),
    ]);

    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    const lead = await sql!`SELECT owner_uid FROM leads WHERE id = ${inquiryId}`;
    expect([ids.hostId, newOwner]).toContain(lead[0].owner_uid);
  });

  it("refuses host confirmation after a concurrent ownership change", async () => {
    const ids = await seed();
    const bookingId = id("book");
    const reference = utr("owner");
    await sql!`INSERT INTO bookings (
      id, venue_id, venue_name, lead_id, owner_uid, owner_email, host_upi_id,
      guest_uid, guest_name, guest_email, guest_phone, event_date, time_slot,
      guest_count, event_type, total_amount, advance_percentage, advance_amount,
      balance_amount, platform_fee, utr, utr_submitted_at, status
    ) VALUES (
      ${bookingId}, ${ids.venueId}, 'Race Venue', ${ids.leadId}, ${ids.hostId},
      ${`${ids.hostId}@example.test`}, 'host@upi', ${ids.guestId}, 'Race Guest',
      ${`${ids.guestId}@example.test`}, '9876543210', ${ids.eventDate}, 'TBD',
      100, 'Wedding', '100000', 20, '20000', '80000', 0, ${reference}, now(),
      'utr_submitted'
    )`;
    await sql!`INSERT INTO utr_ledger (utr, booking_id, lead_id, guest_uid, status)
               VALUES (${reference}, ${bookingId}, ${ids.leadId}, ${ids.guestId}, 'held')`;

    const newOwner = id("host");
    await sql!`INSERT INTO users (id, name, email, role, is_host, email_verified)
               VALUES (${newOwner}, 'New Owner', ${`${newOwner}@example.test`}, 'host', true, true)`;
    await sql!`UPDATE venues SET owner_uid = ${newOwner} WHERE id = ${ids.venueId}`;

    auth.queue = [hostCaller(ids.hostId)];
    const formData = new FormData();
    formData.set("bookingId", bookingId);
    formData.set("statementChecked", "true");
    const result = await confirmBooking(formData);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/ownership changed/i);
    const booking = await sql!`SELECT status, utr_verified FROM bookings WHERE id = ${bookingId}`;
    expect(booking[0].status).toBe("utr_submitted");
    expect(booking[0].utr_verified).toBe(false);
  });
});
