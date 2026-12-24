// db/bookingStay.integration.test.ts — Real PostgreSQL contract for stay
// inquiries and bookings.
//
// Runs only when DATABASE_URL points to a disposable, fully migrated database.
// CI runs it in the schema-replay job after db:bootstrap + db:migrate.
//
// Covered here:
//   • legacy event rows stay events (date_mode default, NULL stay columns),
//   • database CHECKs for the stay range and for per-night quote terms,
//   • the range trigger that rejects overlapping active bookings,
//   • the cancellation release path,
//   • the real submitUTR and submitQuote actions on a stay,
//   • an expired stay quote,
//   • a concurrent race for the same stay range.

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getSql } from "./pool";
import { dbAtomic } from "./transaction";

const auth = vi.hoisted(() => ({
  queue: [] as Array<{ uid: string; email: string; role?: string; isHost?: boolean; emailVerified?: boolean; isAdmin?: boolean }>,
}));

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
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.10" }),
}));

import { submitQuote, submitUTR } from "@/app/actions/booking";
import { submitLead } from "@/app/actions/leads";

const hasDb = Boolean(process.env.DATABASE_URL);
const sql = hasDb ? getSql() : null;
const createdVenues: string[] = [];

function id(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function utr(seed: string): string {
  const body = seed.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 11);
  return `S${body.padEnd(11, "0")}`;
}

async function makeUser(kind: "host" | "guest", label: string): Promise<string> {
  const uid = id(kind);
  await sql!`INSERT INTO users (id, name, email, role, is_host, email_verified)
             VALUES (${uid}, ${label}, ${`${uid}@example.test`}, ${kind === "host" ? "host" : "customer"}, ${kind === "host"}, true)`;
  return uid;
}

async function makeVenue(options: {
  listingType?: "Venue" | "Stay";
  priceUnit?: string;
  hostId: string;
}): Promise<string> {
  const venueId = id("venue");
  await sql!`INSERT INTO venues (
              id, listing_type, property_name, property_type, slug, price, price_unit,
              city, cover_image, owner_uid, owner_name, owner_phone, owner_email,
              host_upi_id, status
            ) VALUES (
              ${venueId}, ${options.listingType ?? "Stay"}, 'Stay Test Venue', 'Homestay',
              ${venueId}, '8500', ${options.priceUnit ?? "night"}, 'Nainital',
              'https://res.cloudinary.com/demo/image/upload/v1/stay.jpg',
              ${options.hostId}, 'Stay Host', '9876543210',
              ${`${options.hostId}@example.test`}, 'host@upi', 'published'
            )`;
  createdVenues.push(venueId);
  return venueId;
}

const guestCaller = (uid: string) => ({
  uid,
  email: `${uid}@example.test`,
  emailVerified: true,
  isAdmin: false,
  isHost: false,
});

const hostCaller = (uid: string) => ({
  uid,
  email: `${uid}@example.test`,
  emailVerified: true,
  isAdmin: false,
  isHost: true,
  role: "host",
});

async function seedStayLead(input: {
  venueId: string;
  hostId: string;
  guestId: string;
  checkIn?: string;
  checkOut?: string;
  nights?: number | null;
  status?: string;
  expiresAt?: Date;
  withQuote?: boolean;
  quoteUnit?: string | null;
}): Promise<string> {
  const leadId = id("lead");
  const checkIn = input.checkIn ?? "2099-02-10";
  const checkOut = input.checkOut ?? "2099-02-13";
  const nights = input.nights === undefined ? 3 : input.nights;
  const withQuote = input.withQuote ?? true;
  const amount = withQuote ? "26700" : null;
  const unit = withQuote ? (input.quoteUnit === undefined ? "night" : input.quoteUnit) : null;
  const expiresAt = input.expiresAt ?? new Date(Date.now() + 24 * 60 * 60 * 1000);

  await sql!`INSERT INTO leads (
              id, venue_id, owner_uid, guest_uid, guest_name, guest_email,
              guest_phone, event_date, date_mode, stay_check_in, stay_check_out,
              stay_nights, guest_count, event_type, time_slot,
              host_quote_amount, quote_unit, quote_nights, quote_nightly_rate,
              quote_fees, status, expires_at
            ) VALUES (
              ${leadId}, ${input.venueId}, ${input.hostId}, ${input.guestId},
              'Stay Guest', ${`${input.guestId}@example.test`}, '9876501111',
              ${checkIn}, 'stay', ${checkIn}, ${checkOut}, ${nights}, 4,
              'Leisure Stay', 'TBD', ${amount}, ${unit}, ${nights}, '8500', '1200',
              ${input.status ?? "quoted"}, ${expiresAt.toISOString()}::timestamptz
            )`;
  return leadId;
}

function utrForm(leadId: string, venueId: string, reference: string): FormData {
  const form = new FormData();
  form.set("leadId", leadId);
  form.set("venueId", venueId);
  form.set("utr", reference);
  return form;
}

afterAll(async () => {
  if (!sql) return;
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

describe.skipIf(!hasDb)("stay inquiry and booking contract", () => {
  beforeEach(() => {
    auth.queue = [];
  });

  it("keeps a legacy event lead classified as an event", async () => {
    const hostId = await makeUser("host", "Legacy Host");
    const guestId = await makeUser("guest", "Legacy Guest");
    const venueId = await makeVenue({ hostId, listingType: "Venue", priceUnit: "per_event" });
    const leadId = id("lead");

    await sql!`INSERT INTO leads (
      id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
      event_date, guest_count, event_type, status
    ) VALUES (
      ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Legacy Guest',
      'legacy@example.test', '9876502222', '2099-03-01', 100, 'Wedding', 'new'
    )`;

    const rows = await sql!`SELECT date_mode, stay_check_in, stay_check_out, stay_nights,
                                   quote_unit, quote_fees, quote_taxes_included
                            FROM leads WHERE id = ${leadId}`;
    expect(rows[0]).toMatchObject({
      date_mode: "event",
      stay_check_in: null,
      stay_check_out: null,
      stay_nights: null,
      quote_unit: null,
      quote_fees: "0.00",
      quote_taxes_included: false,
    });
  });

  it("refuses a stay with no check-out, a same-day range and a reversed range", async () => {
    const hostId = await makeUser("host", "Range Host");
    const guestId = await makeUser("guest", "Range Guest");
    const venueId = await makeVenue({ hostId });

    const insert = (leadId: string, checkOut: string | null, nights: number | null, checkIn = "2099-02-10") =>
      sql!`INSERT INTO leads (
        id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
        event_date, date_mode, stay_check_in, stay_check_out, stay_nights,
        guest_count, event_type, status
      ) VALUES (
        ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Stay Guest',
        'stay@example.test', '9876501111', ${checkIn}, 'stay', ${checkIn},
        ${checkOut}, ${nights}, 2, 'Leisure Stay', 'new'
      )`;

    await expect(insert(id("lead"), null, null)).rejects.toMatchObject({ code: "23514" });
    await expect(insert(id("lead"), "2099-02-10", 0)).rejects.toMatchObject({ code: "23514" });
    await expect(insert(id("lead"), "2099-02-09", -1)).rejects.toMatchObject({ code: "23514" });
    await expect(insert(id("lead"), "2099-02-13", 2)).rejects.toMatchObject({ code: "23514" });

    const okId = id("lead");
    await insert(okId, "2099-02-13", 3);
    const rows = await sql!`SELECT stay_nights FROM leads WHERE id = ${okId}`;
    expect(rows[0].stay_nights).toBe(3);
  });

  it("refuses a quote amount with no unit and a per-night total that does not add up", async () => {
    const hostId = await makeUser("host", "Quote Host");
    const guestId = await makeUser("guest", "Quote Guest");
    const venueId = await makeVenue({ hostId });

    await expect(seedStayLead({ venueId, hostId, guestId, quoteUnit: null }))
      .rejects.toMatchObject({ code: "23514" });

    await expect(sql!`INSERT INTO leads (
        id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
        event_date, date_mode, stay_check_in, stay_check_out, stay_nights,
        guest_count, event_type, host_quote_amount, quote_unit, quote_nights,
        quote_nightly_rate, quote_fees, status
      ) VALUES (
        ${id("lead")}, ${venueId}, ${hostId}, ${guestId}, 'Stay Guest',
        'stay@example.test', '9876501111', '2099-05-01', 'stay', '2099-05-01',
        '2099-05-04', 3, 2, 'Leisure Stay', '99999', 'night', 3, '8500', '1200', 'quoted'
      )`).rejects.toMatchObject({ code: "23514" });
  });

  it("labels a legacy event quote instead of failing and never guesses a stay unit", async () => {
    const hostId = await makeUser("host", "Legacy Quote Host");
    const guestId = await makeUser("guest", "Legacy Quote Guest");
    const venueId = await makeVenue({ hostId, listingType: "Venue", priceUnit: "per_event" });

    // Shape of the MCP quote RPC and older admin tools: amount only.
    const eventLead = id("lead");
    await sql!`INSERT INTO leads (
      id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
      event_date, guest_count, event_type, status
    ) VALUES (
      ${eventLead}, ${venueId}, ${hostId}, ${guestId}, 'MCP Guest',
      'mcp@example.test', '9876504444', '2099-08-01', 80, 'Wedding', 'new'
    )`;
    await sql!`UPDATE leads SET host_quote_amount = '75000', status = 'quoted'
               WHERE id = ${eventLead}`;
    const eventQuote = await sql!`SELECT quote_unit, quote_fees FROM leads WHERE id = ${eventLead}`;
    expect(eventQuote[0]).toMatchObject({ quote_unit: "event", quote_fees: "0.00" });

    // The same shape on a stay is refused: a per-night price needs a rate.
    const stayLead = await seedStayLead({ venueId, hostId, guestId, withQuote: false, status: "new" });
    await expect(sql!`UPDATE leads SET host_quote_amount = '75000' WHERE id = ${stayLead}`)
      .rejects.toMatchObject({ code: "23514" });
  });

  it("rejects an overlapping active stay and accepts the next free range", async () => {
    const hostId = await makeUser("host", "Overlap Host");
    const guestId = await makeUser("guest", "Overlap Guest");
    const venueId = await makeVenue({ hostId });

    const insertBooking = (bookingId: string, checkIn: string, checkOut: string | null, nights: number | null) =>
      sql!`INSERT INTO bookings (
        id, venue_id, venue_name, owner_uid, owner_email, host_upi_id, guest_uid,
        guest_name, guest_email, guest_phone, event_date, checkout_date, nights,
        nightly_rate, fees_amount, time_slot, guest_count, event_type,
        total_amount, advance_percentage, advance_amount, balance_amount,
        platform_fee, status
      ) VALUES (
        ${bookingId}, ${venueId}, 'Stay Test Venue', ${hostId},
        ${`${hostId}@example.test`}, 'host@upi', ${guestId}, 'Stay Guest',
        'stay@example.test', '9876501111', ${checkIn}, ${checkOut}, ${nights},
        ${checkOut ? "8500" : null}, 0, 'TBD', 2, 'Leisure Stay',
        '26700', 20, '5340', '21360', 0, 'slot_locked'
      )`;

    await insertBooking(id("book"), "2099-02-10", "2099-02-13", 3);
    await expect(insertBooking(id("book"), "2099-02-12", "2099-02-15", 3))
      .rejects.toMatchObject({ code: "23505" });
    await expect(insertBooking(id("book"), "2099-02-09", "2099-02-11", 2))
      .rejects.toMatchObject({ code: "23505" });
    // An event on a stay night also conflicts.
    await expect(insertBooking(id("book"), "2099-02-11", null, null))
      .rejects.toMatchObject({ code: "23505" });
    // The check-out day is free.
    const adjacentId = id("book");
    await insertBooking(adjacentId, "2099-02-13", "2099-02-16", 3);

    // Cancelling the second stay releases its range for a new hold.
    await sql!`UPDATE bookings SET status = 'cancelled' WHERE id = ${adjacentId}`;
    await insertBooking(id("book"), "2099-02-13", "2099-02-16", 3);
  });

  it("persists the stay range and per-night quote on a real payment submission", async () => {
    const hostId = await makeUser("host", "Pay Host");
    const guestId = await makeUser("guest", "Pay Guest");
    const venueId = await makeVenue({ hostId });
    const leadId = await seedStayLead({ venueId, hostId, guestId });

    auth.queue = [guestCaller(guestId)];
    const result = await submitUTR(utrForm(leadId, venueId, utr("stayone")));
    expect(result.success, JSON.stringify(result)).toBe(true);

    const rows = await sql!`SELECT event_date, checkout_date, nights, nightly_rate,
                                   fees_amount, total_amount, advance_amount, status
                            FROM bookings WHERE lead_id = ${leadId}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      event_date: "2099-02-10",
      checkout_date: "2099-02-13",
      nights: 3,
      nightly_rate: "8500.00",
      fees_amount: "1200.00",
      total_amount: "26700.00",
      advance_amount: "5340.00",
      status: "utr_submitted",
    });
  });

  it("refuses payment for a stay range that another booking already holds", async () => {
    const hostId = await makeUser("host", "Hold Host");
    const guestId = await makeUser("guest", "Hold Guest");
    const otherGuest = await makeUser("guest", "Other Guest");
    const venueId = await makeVenue({ hostId });
    const firstLead = await seedStayLead({ venueId, hostId, guestId });
    const secondLead = await seedStayLead({
      venueId, hostId, guestId: otherGuest, checkIn: "2099-02-12", checkOut: "2099-02-15", nights: 3,
    });

    auth.queue = [guestCaller(guestId)];
    const first = await submitUTR(utrForm(firstLead, venueId, utr("holdone")));
    expect(first.success).toBe(true);

    auth.queue = [guestCaller(otherGuest)];
    const second = await submitUTR(utrForm(secondLead, venueId, utr("holdtwo")));
    expect(second.success).toBe(false);
    if (!second.success) expect(second.error).toMatch(/just booked|already used/i);

    const bookings = await sql!`SELECT count(*)::int AS count FROM bookings WHERE venue_id = ${venueId}`;
    expect(bookings[0].count).toBe(1);
  });

  it("refuses an expired stay quote and keeps the durable expired state", async () => {
    const hostId = await makeUser("host", "Expired Host");
    const guestId = await makeUser("guest", "Expired Guest");
    const venueId = await makeVenue({ hostId });
    const leadId = await seedStayLead({
      venueId, hostId, guestId, expiresAt: new Date(Date.now() - 60_000),
    });

    auth.queue = [guestCaller(guestId)];
    const result = await submitUTR(utrForm(leadId, venueId, utr("expiredstay")));

    expect(result.success).toBe(false);
    const lead = await sql!`SELECT status FROM leads WHERE id = ${leadId}`;
    const booking = await sql!`SELECT count(*)::int AS count FROM bookings WHERE lead_id = ${leadId}`;
    expect(lead[0].status).toBe("expired");
    expect(booking[0].count).toBe(0);
  });

  it("keeps a legacy event booking free of stay fields", async () => {
    const hostId = await makeUser("host", "Event Host");
    const guestId = await makeUser("guest", "Event Guest");
    const venueId = await makeVenue({ hostId, listingType: "Venue", priceUnit: "per_event" });
    const leadId = id("lead");
    await sql!`INSERT INTO leads (
      id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
      event_date, guest_count, event_type, time_slot, host_quote_amount,
      quote_unit, status, expires_at
    ) VALUES (
      ${leadId}, ${venueId}, ${hostId}, ${guestId}, 'Event Guest',
      'event@example.test', '9876503333', '2099-04-01', 100, 'Wedding', 'TBD',
      '150000', 'event', 'quoted', now() + interval '1 day'
    )`;

    auth.queue = [guestCaller(guestId)];
    const result = await submitUTR(utrForm(leadId, venueId, utr("legacy")));
    expect(result.success, JSON.stringify(result)).toBe(true);

    const rows = await sql!`SELECT date_mode, checkout_date, nights, nightly_rate
                            FROM bookings b JOIN leads l ON l.id = b.lead_id
                            WHERE b.lead_id = ${leadId}`;
    expect(rows[0]).toMatchObject({
      date_mode: "event",
      checkout_date: null,
      nights: null,
      nightly_rate: null,
    });
  });

  it("quotes a stay per night, caps the expiry at check-in and refuses a bad unit or total", async () => {
    const hostId = await makeUser("host", "Quote Action Host");
    const guestId = await makeUser("guest", "Quote Action Guest");
    const venueId = await makeVenue({ hostId });
    const leadId = await seedStayLead({ venueId, hostId, guestId, withQuote: false, status: "new" });

    const quoteForm = (fields: Record<string, string>) => {
      const form = new FormData();
      form.set("leadId", leadId);
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      return form;
    };

    auth.queue = [hostCaller(hostId), hostCaller(hostId), hostCaller(hostId), hostCaller(hostId)];

    // A stay is per night by product rule, so a bare total with no nightly
    // rate is refused instead of being divided by the night count.
    const missingUnit = await submitQuote(quoteForm({ hostQuoteAmount: "10000" }));
    expect(missingUnit.success).toBe(false);
    if (!missingUnit.success) expect(missingUnit.error).toMatch(/nightly rate/i);

    const zeroRate = await submitQuote(quoteForm({ quoteUnit: "night", nightlyRate: "0" }));
    expect(zeroRate.success).toBe(false);

    const wrongTotal = await submitQuote(quoteForm({
      quoteUnit: "night", nightlyRate: "8500", fees: "1200", hostQuoteAmount: "10000",
    }));
    expect(wrongTotal.success).toBe(false);
    if (!wrongTotal.success) expect(wrongTotal.error).toMatch(/must equal/i);

    const accepted = await submitQuote(quoteForm({
      quoteUnit: "night", nightlyRate: "8500", fees: "1200", taxesIncluded: "false",
      taxesNote: "GST extra at 12%",
    }));
    expect(accepted.success, JSON.stringify(accepted)).toBe(true);

    const rows = await sql!`SELECT host_quote_amount, quote_unit, quote_nights,
                                   quote_nightly_rate, quote_fees, quote_taxes_included,
                                   quote_taxes_note, expires_at, status
                            FROM leads WHERE id = ${leadId}`;
    expect(rows[0]).toMatchObject({
      host_quote_amount: "26700.00",
      quote_unit: "night",
      quote_nights: 3,
      quote_nightly_rate: "8500.00",
      quote_fees: "1200.00",
      quote_taxes_included: false,
      quote_taxes_note: "GST extra at 12%",
      status: "quoted",
    });
    // Check-in is 2099-02-10, far beyond the 48-hour window, so the window wins.
    const expiryMs = new Date(rows[0].expires_at).getTime();
    expect(expiryMs).toBeGreaterThan(Date.now() + 47 * 60 * 60 * 1000);
    expect(expiryMs).toBeLessThanOrEqual(Date.now() + 48 * 60 * 60 * 1000);
  });

  it("accepts exactly one of two concurrent payments for overlapping stay ranges", async () => {
    const rounds = 5;
    const outcomes: string[] = [];

    for (let round = 0; round < rounds; round++) {
      const hostId = await makeUser("host", "Race Host");
      const firstGuest = await makeUser("guest", "Race Guest One");
      const secondGuest = await makeUser("guest", "Race Guest Two");
      const venueId = await makeVenue({ hostId });
      const day = String((round % 20) + 1).padStart(2, "0");
      const firstLead = await seedStayLead({
        venueId, hostId, guestId: firstGuest, checkIn: `2099-06-${day}`, checkOut: `2099-06-${String((round % 20) + 4).padStart(2, "0")}`, nights: 3,
      });
      const secondLead = await seedStayLead({
        venueId, hostId, guestId: secondGuest, checkIn: `2099-06-${String((round % 20) + 2).padStart(2, "0")}`, checkOut: `2099-06-${String((round % 20) + 5).padStart(2, "0")}`, nights: 3,
      });

      auth.queue = [guestCaller(firstGuest), guestCaller(secondGuest)];
      const results = await Promise.all([
        submitUTR(utrForm(firstLead, venueId, utr(`s1${round}`))),
        submitUTR(utrForm(secondLead, venueId, utr(`s2${round}`))),
      ]);
      const accepted = results.filter((result) => result.success).length;
      const bookings = await sql!`SELECT count(*)::int AS count FROM bookings WHERE venue_id = ${venueId}`;
      outcomes.push(`${accepted}/${bookings[0].count}`);
      expect(accepted, JSON.stringify(results)).toBe(1);
      expect(bookings[0].count).toBe(1);
    }

    console.log(`overlapping stay race: ${rounds} iterations, outcomes=${outcomes.join(",")}`);
  });

  it("creates a stay inquiry through the real action with server-computed nights", async () => {
    const hostId = await makeUser("host", "Inquiry Host");
    const venueId = await makeVenue({ hostId });

    const result = await submitLead({
      venueId,
      guestName: "Asha Rao",
      guestPhone: "9876543210",
      checkInDate: "2099-07-01",
      checkOutDate: "2099-07-05",
      guestCount: 2,
      eventType: "Leisure Stay",
      idempotencyKey: `stay-inquiry-${Date.now()}`,
    });

    expect(result.success, JSON.stringify(result)).toBe(true);
    const leadId = result.success ? result.data!.leadId : "";
    const rows = await sql!`SELECT date_mode, event_date, stay_check_in, stay_check_out, stay_nights
                            FROM leads WHERE id = ${leadId}`;
    expect(rows[0]).toMatchObject({
      date_mode: "stay",
      event_date: "2099-07-01",
      stay_check_in: "2099-07-01",
      stay_check_out: "2099-07-05",
      stay_nights: 4,
    });

    // A same-day range is refused before any row is written.
    const sameDay = await submitLead({
      venueId,
      guestName: "Asha Rao",
      guestPhone: "9876543210",
      checkInDate: "2099-07-01",
      checkOutDate: "2099-07-01",
      guestCount: 2,
    });
    expect(sameDay.success).toBe(false);
    if (!sameDay.success) expect(sameDay.error).toMatch(/after check-in/i);
  });
});
