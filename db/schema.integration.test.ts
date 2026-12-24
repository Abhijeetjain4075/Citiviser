// db/schema.integration.test.ts — Schema invariants against a REAL PostgreSQL.
//
// These assertions cover the guarantees the booking engine delegates to the
// database: double-booking rejection, UTR ledger uniqueness, foreign keys that
// stop orphan rows, and the Data-API lockdown that keeps browser roles out of
// business tables. Unit tests mock Drizzle, so before this file nothing proved
// the constraints actually existed in the replayed schema.
//
// Behaviour:
//   • Skipped entirely when DATABASE_URL is unset, so `npm test` stays
//     hermetic on a machine with no database.
//   • Runs against an already-migrated database (`npm run db:bootstrap` +
//     `npm run db:migrate`). It never creates schema; it only writes fixture
//     rows and removes them again.
//
// CI runs it inside the `schema-replay` job immediately after the 12-migration
// replay, which is the only place the schema is guaranteed to be real.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/db/pool";

const hasDatabase = Boolean(process.env.DATABASE_URL);

/** PostgreSQL SQLSTATE of a thrown driver error, when it has one. */
function sqlState(err: unknown): string | undefined {
  if (err && typeof err === "object" && "code" in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === "string" ? code : undefined;
  }
  return undefined;
}

const RUN = `it-${Date.now().toString(36)}`;
const uid = (label: string) => `${RUN}-${label}`;

const GUEST_UID = uid("guest");
const HOST_UID = uid("host");
const VENUE_ID = uid("venue");
const VENUE_SLUG = uid("venue-slug");
const LEAD_ID = uid("lead");
const BOOKING_1 = uid("booking1");
const BOOKING_2 = uid("booking2");
const BOOKING_3 = uid("booking3");
const UTR_1 = "ITUTR0000001";
const EVENT_DATE = "2099-12-31";

describe.skipIf(!hasDatabase)("schema invariants (real PostgreSQL)", () => {
  const sql = hasDatabase ? getSql() : null;

  beforeAll(async () => {
    if (!sql) return;

    // Fixture users: the host owns the venue, the guest books it. Foreign keys
    // added by migration 0009 make both mandatory.
    await sql`
      INSERT INTO public.users (id, name, email, role)
      VALUES
        (${GUEST_UID}, 'Integration Guest', ${`${RUN}-guest@example.test`}, 'customer'),
        (${HOST_UID}, 'Integration Host', ${`${RUN}-host@example.test`}, 'host')
      ON CONFLICT (id) DO NOTHING
    `;

    await sql`
      INSERT INTO public.venues (id, property_name, property_type, slug, price, status, owner_uid)
      VALUES (${VENUE_ID}, 'Integration Venue', 'Banquet Hall', ${VENUE_SLUG}, 100000, 'published', ${HOST_UID})
      ON CONFLICT (id) DO NOTHING
    `;

    await sql`
      INSERT INTO public.leads (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone, event_date, guest_count, event_type, time_slot, status)
      VALUES (${LEAD_ID}, ${VENUE_ID}, ${HOST_UID}, ${GUEST_UID}, 'Integration Guest', ${`${RUN}-guest@example.test`}, '9999999999', ${EVENT_DATE}, 100, 'Wedding', 'Lunch', 'pending_utr')
      ON CONFLICT (id) DO NOTHING
    `;
  });

  afterAll(async () => {
    if (!sql) return;
    await sql`DELETE FROM public.utr_ledger WHERE guest_uid = ${GUEST_UID}`;
    await sql`DELETE FROM public.bookings WHERE venue_id = ${VENUE_ID}`;
    await sql`DELETE FROM public.leads WHERE id = ${LEAD_ID}`;
    await sql`DELETE FROM public.venues WHERE id = ${VENUE_ID}`;
    await sql`DELETE FROM public.users WHERE id IN (${GUEST_UID}, ${HOST_UID})`;
    await sql.end();
  });

  it("rejects a second ACTIVE booking for the same venue, date and slot", async () => {
    if (!sql) return;
    await sql`
      INSERT INTO public.bookings (
        id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
        guest_uid, guest_name, guest_email, guest_phone,
        event_date, time_slot, guest_count, event_type,
        total_amount, advance_amount, balance_amount, lead_id, status
      ) VALUES (
        ${BOOKING_1}, ${VENUE_ID}, 'Integration Venue', ${HOST_UID}, 'host@example.test', 'host@upi',
        ${GUEST_UID}, 'Integration Guest', 'guest@example.test', '9999999999',
        ${EVENT_DATE}, 'Lunch', 100, 'Wedding',
        100000, 20000, 80000, ${LEAD_ID}, 'slot_locked'
      )
    `;

    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.bookings (
          id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
          guest_uid, guest_name, guest_email, guest_phone,
          event_date, time_slot, guest_count, event_type,
          total_amount, advance_amount, balance_amount, status
        ) VALUES (
          ${BOOKING_2}, ${VENUE_ID}, 'Integration Venue', ${HOST_UID}, 'host@example.test', 'host@upi',
          ${GUEST_UID}, 'Integration Guest', 'guest@example.test', '9999999999',
          ${EVENT_DATE}, 'Lunch', 100, 'Wedding',
          100000, 20000, 80000, 'slot_locked'
        )
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23505");
  });

  it("rejects a second active booking for the same venue and date with a different slot", async () => {
    if (!sql) return;
    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.bookings (
          id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
          guest_uid, guest_name, guest_email, guest_phone,
          event_date, time_slot, guest_count, event_type,
          total_amount, advance_amount, balance_amount, status
        ) VALUES (
          ${BOOKING_2}, ${VENUE_ID}, 'Integration Venue', ${HOST_UID}, 'host@example.test', 'host@upi',
          ${GUEST_UID}, 'Integration Guest', 'guest@example.test', '9999999999',
          ${EVENT_DATE}, 'Dinner', 100, 'Wedding',
          100000, 20000, 80000, 'slot_locked'
        )
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23505");
  });

  it("normalizes UTR case and surrounding spaces before the ledger primary key", async () => {
    if (!sql) return;
    const normalized = "ITUTR0000002";
    await sql`
      INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid)
      VALUES (${`  ${normalized.toLowerCase()}  `}, ${BOOKING_1}, ${LEAD_ID}, ${GUEST_UID})
    `;

    const stored = await sql<{ utr: string }[]>`
      SELECT utr FROM public.utr_ledger WHERE utr = ${normalized}
    `;
    expect(stored[0]?.utr).toBe(normalized);

    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid)
        VALUES (${normalized}, ${BOOKING_1}, ${LEAD_ID}, ${GUEST_UID})
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23505");
  });

  it("allows the same slot once the first booking is cancelled", async () => {
    if (!sql) return;
    // The uniqueness index is partial on active statuses, so a cancelled row
    // must not keep the slot locked.
    await sql`
      INSERT INTO public.bookings (
        id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
        guest_uid, guest_name, guest_email, guest_phone,
        event_date, time_slot, guest_count, event_type,
        total_amount, advance_amount, balance_amount, status
      ) VALUES (
        ${BOOKING_3}, ${VENUE_ID}, 'Integration Venue', ${HOST_UID}, 'host@example.test', 'host@upi',
        ${GUEST_UID}, 'Integration Guest', 'guest@example.test', '9999999999',
        ${EVENT_DATE}, 'Lunch', 100, 'Wedding',
        100000, 20000, 80000, 'cancelled'
      )
    `;

    const rows = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM public.bookings WHERE venue_id = ${VENUE_ID}
    `;
    expect(rows[0]?.count).toBe("2");
  });

  it("rejects a replayed UTR at the ledger primary key", async () => {
    if (!sql) return;
    await sql`
      INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid)
      VALUES (${UTR_1}, ${BOOKING_1}, ${LEAD_ID}, ${GUEST_UID})
    `;

    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid)
        VALUES (${UTR_1}, ${BOOKING_3}, ${LEAD_ID}, ${GUEST_UID})
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23505");
  });

  it("rejects a booking for a venue that does not exist (FK 0009)", async () => {
    if (!sql) return;
    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.bookings (
          id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
          guest_uid, guest_name, guest_email, guest_phone,
          event_date, time_slot, guest_count, event_type,
          total_amount, advance_amount, balance_amount, status
        ) VALUES (
          ${uid("booking-orphan")}, ${uid("missing-venue")}, 'Ghost Venue', ${HOST_UID}, 'host@example.test', 'host@upi',
          ${GUEST_UID}, 'Integration Guest', 'guest@example.test', '9999999999',
          ${EVENT_DATE}, 'Dinner', 10, 'Wedding',
          1000, 200, 800, 'slot_locked'
        )
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23503");
  });

  it("rejects duplicate user emails through the partial unique index", async () => {
    if (!sql) return;
    let code: string | undefined;
    try {
      await sql`
        INSERT INTO public.users (id, email, role)
        VALUES (${uid("dupe-email")}, ${`${RUN}-guest@example.test`}, 'customer')
      `;
    } catch (err) {
      code = sqlState(err);
    }

    expect(code).toBe("23505");
  });

  it("denies browser roles any access to business tables", async () => {
    if (!sql) return;
    for (const role of ["anon", "authenticated"] as const) {
      let code: string | undefined;
      let rowsSeen: number | undefined;
      try {
        const rows = await sql.begin(async (tx) => {
          await tx.unsafe(`SET LOCAL ROLE ${role}`);
          return tx<{ count: string }[]>`SELECT count(*)::text AS count FROM public.users`;
        });
        rowsSeen = Number(rows[0]?.count ?? 0);
      } catch (err) {
        code = sqlState(err);
      }

      // Either the privilege check refuses outright (42501) or RLS returns no
      // rows. Both are acceptable; seeing rows is not.
      expect(code === "42501" || rowsSeen === 0).toBe(true);
    }
  });

  it("keeps service_role read access for the server-side MCP reader", async () => {
    if (!sql) return;
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe("SET LOCAL ROLE service_role");
      return tx<{ count: string }[]>`SELECT count(*)::text AS count FROM public.venues`;
    });
    expect(Number(rows[0]?.count ?? 0)).toBeGreaterThanOrEqual(1);
  });
});
