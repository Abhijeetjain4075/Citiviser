// tests/e2e/lead-booking.spec.ts — the revenue path, end to end.
//
// Every other suite stops at page rendering. These tests drive the two writes
// Citiviser actually exists to perform:
//
//   1. an anonymous visitor submits a real inquiry through /inquire/[venueId]
//      (server action -> Postgres `leads`), and
//   2. a signed-in guest pays a host-quoted inquiry and submits a UTR through
//      /booking/[venueId] (server action -> `bookings` + `utr_ledger`).
//
// Both assert the persisted rows, not just the redirect, because the write is
// the product. The fixtures create the one state the seed cannot: a published,
// host-owned venue that accepts inquiries and UPI advances.
//
// Requires the seeded Postgres database and the local auth stub:
//   E2E_AUTH_STUB=1 E2E_AUTH_STUB_KEYS=... NEXT_PUBLIC_SUPABASE_URL=...
//   DATABASE_URL=... PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 \
//   npx playwright test tests/e2e/lead-booking.spec.ts

import { test, expect, type BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { randomInt } from "node:crypto";
import {
  loadStubKeys,
  signAccessToken,
  sessionCookies,
  type SessionSubject,
  type StubKeys,
} from "./support/authSession";

const keysPath = process.env.E2E_AUTH_STUB_KEYS;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const appUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

const enabled =
  process.env.E2E_AUTH_STUB === "1" &&
  Boolean(keysPath) &&
  Boolean(supabaseUrl) &&
  Boolean(databaseUrl);

const RUN = `e2e-${Date.now().toString(36)}`;
const HOST: SessionSubject = {
  sub: `${RUN}-host`,
  email: `${RUN}-host@example.test`,
  role: "host",
  name: "E2E Host",
};
const GUEST: SessionSubject = {
  sub: `${RUN}-guest`,
  email: `${RUN}-guest@example.test`,
  role: "customer",
  name: "E2E Guest",
};

// The inquiry and the booking use separate, independently-created leads so a
// failure in one flow cannot disguise itself as a fixture problem in the other.
const VENUE_ID = `venue-${RUN}`;
const VENUE_SLUG = `lead-booking-${RUN}`;
const QUOTED_LEAD_ID = `lead-quoted-${RUN}`;
const EVENT_DATE = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);
// A different date, so the slot-conflict rule cannot mask the UTR-replay rule.
const SECOND_EVENT_DATE = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
  .toISOString()
  .slice(0, 10);

/** 12-character alphanumeric reference, distinct on every attempt. */
function freshUtr(): string {
  const raw = `${Date.now().toString(36)}${randomInt(0, 1e6).toString(36)}`.toUpperCase();
  return `${raw}${"X".repeat(12)}`.slice(0, 12);
}

function keys(): StubKeys {
  if (!keysPath) throw new Error("E2E_AUTH_STUB_KEYS is not set");
  return loadStubKeys(keysPath);
}

async function signIn(context: BrowserContext, subject: SessionSubject) {
  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  const token = signAccessToken(keys(), subject, 3600);
  await context.addCookies(sessionCookies(supabaseUrl, appUrl, token, subject, 3600));
}

test.describe("lead submission and booking (seeded Postgres)", () => {
  test.skip(
    !enabled,
    "Set E2E_AUTH_STUB=1, E2E_AUTH_STUB_KEYS, NEXT_PUBLIC_SUPABASE_URL and DATABASE_URL with the stub and seed running.",
  );

  let sql: postgres.Sql;

  test.beforeAll(async () => {
    sql = postgres(databaseUrl!, { max: 2, prepare: false });

    // Both identities exist before any lead references them: leads.guest_uid
    // and leads.owner_uid are real foreign keys into public.users.
    for (const user of [HOST, GUEST]) {
      await sql`
        INSERT INTO public.users (id, email, name, role, is_host, email_verified)
        VALUES (${user.sub}, ${user.email}, ${user.name ?? "E2E"}, ${user.role ?? "customer"}, ${user.role === "host"}, true)
        ON CONFLICT (id) DO NOTHING
      `;
    }

    await sql`
      INSERT INTO public.venues (
        id, property_name, property_type, listing_type, slug, city, state, country,
        price, min_guest_capacity, max_guest_capacity,
        owner_uid, owner_name, owner_phone, owner_email, host_upi_id,
        status, verified
      ) VALUES (
        ${VENUE_ID}, ${"E2E Riverside Banquet"}, ${"Banquet Hall"}, ${"Venue"}, ${VENUE_SLUG},
        ${"Pune"}, ${"Maharashtra"}, ${"India"},
        ${"150000"}, 50, 500,
        ${HOST.sub}, ${HOST.name ?? "E2E Host"}, ${"9876500001"}, ${HOST.email},
        ${"e2ehost@upi"}, ${"published"}, true
      )
    `;

    // A host-quoted inquiry awaiting the guest's advance: the only state from
    // which the booking page will accept a UTR.
    await sql`
      INSERT INTO public.leads (
        id, venue_id, owner_uid, guest_uid,
        guest_name, guest_email, guest_phone,
        event_date, guest_count, event_type, message, time_slot,
        host_quote, host_quote_amount, quote_unit, status, expires_at
      ) VALUES (
        ${QUOTED_LEAD_ID}, ${VENUE_ID}, ${HOST.sub}, ${GUEST.sub},
        ${"Priya Nair"}, ${GUEST.email}, ${"9876501234"},
        ${EVENT_DATE}, 180, ${"Reception"}, ${"Need a stage for the sangeet."}, ${"TBD"},
        ${"Includes banquet hall, basic lighting and parking."}, ${"150000"}, ${"event"}, ${"quoted"},
        ${new Date(Date.now() + 24 * 60 * 60 * 1000)}
      )
    `;
  });

  test.afterAll(async () => {
    if (!sql) return;
    await sql`DELETE FROM public.utr_ledger WHERE booking_id IN (SELECT id FROM public.bookings WHERE venue_id = ${VENUE_ID})`;
    await sql`DELETE FROM public.bookings WHERE venue_id = ${VENUE_ID}`;
    await sql`DELETE FROM public.leads WHERE venue_id = ${VENUE_ID}`;
    await sql`DELETE FROM public.venues WHERE id = ${VENUE_ID}`;
    await sql`DELETE FROM public.rate_limits WHERE key LIKE ${`%${VENUE_ID}%`}`;
    await sql.end();
  });

  test("an anonymous inquiry is persisted and lands on its tracker", async ({ page }) => {
    await page.goto(`/inquire/${VENUE_ID}`);
    await expect(page.getByRole("heading", { name: "Request Availability" })).toBeVisible();
    // Venue context arrives from the public projection endpoint.
    await expect(page.getByRole("link", { name: "E2E Riverside Banquet" })).toBeVisible();

    await page.fill("#inq-name", "Priya Nair");
    await page.fill("#inq-phone", "9876501234");
    await page.fill("#inq-date", EVENT_DATE);
    await page.fill("#inq-count", "180");
    await page.selectOption("#inq-type", "Reception");
    await page.getByRole("checkbox", { name: /DJ & Music Required/ }).check();
    await page.fill("#inq-msg", "Need a stage for the sangeet.");

    await page.getByRole("button", { name: /request direct quote/i }).click();

    // generateId() separates the prefix with an underscore: /track/lead_<token>.
    await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/track\/lead[-_]/);
    const leadId = new URL(page.url()).pathname.split("/").pop()!;

    const rows = await sql<
      {
        venue_id: string;
        owner_uid: string | null;
        guest_uid: string | null;
        guest_name: string;
        guest_phone: string;
        event_date: string;
        guest_count: number;
        event_type: string;
        message: string | null;
        status: string;
      }[]
    >`
      SELECT venue_id, owner_uid, guest_uid, guest_name, guest_phone, event_date,
             guest_count, event_type, message, status
        FROM public.leads
       WHERE id = ${leadId}
    `;

    expect(rows).toHaveLength(1);
    expect(rows[0].venue_id).toBe(VENUE_ID);
    expect(rows[0].owner_uid).toBe(HOST.sub);
    // Anonymous by design: no client-supplied identity is trusted.
    expect(rows[0].guest_uid).toBeNull();
    expect(rows[0].guest_name).toBe("Priya Nair");
    expect(rows[0].guest_phone).toBe("9876501234");
    expect(rows[0].event_date).toBe(EVENT_DATE);
    expect(rows[0].guest_count).toBe(180);
    expect(rows[0].event_type).toBe("Reception");
    expect(rows[0].message).toContain("DJ & Music required");
    expect(rows[0].message).toContain("Need a stage for the sangeet.");
    expect(rows[0].status).toBe("new");
  });

  test("an inquiry for a past date is refused without a write", async ({ page }) => {
    await page.goto(`/inquire/${VENUE_ID}`);
    const before = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM public.leads
       WHERE venue_id = ${VENUE_ID} AND guest_name = 'Past Date Guest'
    `;

    // The input's min= is today and the browser blocks an invalid submit, so
    // disable native validation and drive React's own value setter: the server
    // rule, not the browser, is what this test is about.
    await page.locator("form").evaluate((form) => form.setAttribute("novalidate", ""));
    await page.fill("#inq-name", "Past Date Guest");
    await page.fill("#inq-phone", "9876501234");
    await page.$eval("#inq-date", (element) => {
      const input = element as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "2020-01-01");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.fill("#inq-count", "180");
    await page.getByRole("button", { name: /request direct quote/i }).click();

    // Scope to the form: Next.js also renders a route-announcer with role=alert.
    await expect(page.locator('form [role="alert"]')).toContainText(/future event date/i);
    expect(new URL(page.url()).pathname).toBe(`/inquire/${VENUE_ID}`);

    const after = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM public.leads
       WHERE venue_id = ${VENUE_ID} AND guest_name = 'Past Date Guest'
    `;
    expect(after[0].count).toBe(before[0].count);
  });

  test("a quoted inquiry becomes a booking when the guest submits a UTR", async ({
    page,
    context,
  }) => {
    await signIn(context, GUEST);
    await page.goto(`/booking/${VENUE_ID}?leadId=${QUOTED_LEAD_ID}`);

    await expect(page.getByRole("heading", { name: "Review Host Quote" })).toBeVisible();
    await expect(page.getByText("E2E Riverside Banquet")).toBeVisible();
    await expect(page.getByText(/150000/).first()).toBeVisible();
    await expect(page.getByText("₹30,000")).toBeVisible();

    await page.getByRole("button", { name: /continue to direct upi transfer/i }).click();
    // The desktop block and the mobile <details> both render the copy button.
    await expect(
      page.getByRole("button", { name: /copy upi id: e2ehost@upi/i }).first(),
    ).toBeVisible();
    await page.getByRole("button", { name: /i have sent the transfer/i }).click();

    const utr = freshUtr();
    await page.getByPlaceholder("12-character reference").fill(utr);
    await page.getByRole("button", { name: /submit utr for host review/i }).click();

    await expect.poll(() => new URL(page.url()).pathname).toBe(`/track/${QUOTED_LEAD_ID}`);

    const bookings = await sql<
      {
        id: string;
        lead_id: string | null;
        guest_uid: string;
        owner_uid: string;
        host_upi_id: string;
        total_amount: string;
        advance_amount: string;
        balance_amount: string;
        advance_percentage: number;
        utr: string;
        utr_verified: boolean;
        status: string;
      }[]
    >`
      SELECT id, lead_id, guest_uid, owner_uid, host_upi_id, total_amount,
             advance_amount, balance_amount, advance_percentage, utr,
             utr_verified, status
        FROM public.bookings
       WHERE venue_id = ${VENUE_ID}
    `;

    expect(bookings).toHaveLength(1);
    expect(bookings[0].lead_id).toBe(QUOTED_LEAD_ID);
    // Identity comes from the verified session, never from the browser.
    expect(bookings[0].guest_uid).toBe(GUEST.sub);
    expect(bookings[0].owner_uid).toBe(HOST.sub);
    expect(bookings[0].host_upi_id).toBe("e2ehost@upi");
    expect(Number(bookings[0].total_amount)).toBe(150000);
    expect(Number(bookings[0].advance_amount)).toBe(30000);
    expect(Number(bookings[0].balance_amount)).toBe(120000);
    expect(bookings[0].advance_percentage).toBe(20);
    expect(bookings[0].utr).toBe(utr);
    expect(bookings[0].utr_verified).toBe(false);
    expect(bookings[0].status).toBe("utr_submitted");

    const leads = await sql<{ status: string }[]>`
      SELECT status FROM public.leads WHERE id = ${QUOTED_LEAD_ID}
    `;
    expect(leads[0].status).toBe("pending_utr");

    const ledger = await sql<{ status: string; booking_id: string; guest_uid: string }[]>`
      SELECT status, booking_id, guest_uid FROM public.utr_ledger WHERE utr = ${utr}
    `;
    expect(ledger).toHaveLength(1);
    expect(ledger[0].status).toBe("held");
    expect(ledger[0].booking_id).toBe(bookings[0].id);
    expect(ledger[0].guest_uid).toBe(GUEST.sub);
  });

  test("a UTR already burned by another booking is rejected", async ({ page, context }) => {
    const bookings = await sql<{ utr: string }[]>`
      SELECT utr FROM public.bookings WHERE venue_id = ${VENUE_ID} LIMIT 1
    `;
    test.skip(bookings.length === 0, "Depends on the booking created above.");

    // A second quoted inquiry, so the only reason left to refuse is the UTR.
    const secondLeadId = `lead-second-${RUN}`;
    await sql`
      INSERT INTO public.leads (
        id, venue_id, owner_uid, guest_uid,
        guest_name, guest_email, guest_phone,
        event_date, guest_count, event_type, time_slot,
        host_quote_amount, quote_unit, status, expires_at
      ) VALUES (
        ${secondLeadId}, ${VENUE_ID}, ${HOST.sub}, ${GUEST.sub},
        ${"Second Guest"}, ${GUEST.email}, ${"9876505678"},
        ${SECOND_EVENT_DATE}, 120, ${"Wedding"}, ${"TBD"},
        ${"100000"}, ${"event"}, ${"quoted"}, ${new Date(Date.now() + 24 * 60 * 60 * 1000)}
      )
    `;

    await signIn(context, GUEST);
    await page.goto(`/booking/${VENUE_ID}?leadId=${secondLeadId}`);
    await page.getByRole("button", { name: /continue to direct upi transfer/i }).click();
    await page.getByRole("button", { name: /i have sent the transfer/i }).click();
    await page.getByPlaceholder("12-character reference").fill(bookings[0].utr);
    await page.getByRole("button", { name: /submit utr for host review/i }).click();

    await expect(page.getByText(/already been used/i)).toBeVisible();
    const count = await sql<{ count: string }[]>`
      SELECT count(*)::text AS count FROM public.bookings WHERE venue_id = ${VENUE_ID}
    `;
    expect(count[0].count).toBe("1");
  });
});
