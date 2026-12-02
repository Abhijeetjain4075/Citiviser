// tests/e2e/auth-boundary.spec.ts — the real identity boundary, end to end.
//
// Every other suite runs signed out, so the authorization path (proxy ->
// @supabase/ssr getClaims -> requireAuth/requireAdmin -> public.users mirror)
// was never executed. This suite mints RS256 tokens signed by the local auth
// stub's key, installs them in the SDK's own cookie format, and asserts what the
// live server actually does with them — including that forged and expired tokens
// are rejected and that an authenticated request mirrors the profile into
// Postgres (which is what the foreign keys on bookings/leads depend on).
//
// Skipped unless the stub is running:
//   node test/support/supabase-auth-stub.mjs &
//   E2E_AUTH_STUB=1 E2E_AUTH_STUB_KEYS=/tmp/citiviser-auth-stub-keys.json \
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 DATABASE_URL=... \
//   npx playwright test tests/e2e/auth-boundary.spec.ts

import { test, expect, type BrowserContext } from "@playwright/test";
import postgres from "postgres";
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
  process.env.E2E_AUTH_STUB === "1" && Boolean(keysPath) && Boolean(supabaseUrl);

const RUN = `e2e-${Date.now().toString(36)}`;
const CUSTOMER: SessionSubject = {
  sub: `${RUN}-customer`,
  email: `${RUN}-customer@example.test`,
  role: "customer",
  name: "E2E Customer",
};
const ADMIN: SessionSubject = {
  sub: `${RUN}-admin`,
  email: `${RUN}-admin@example.test`,
  role: "admin",
  name: "E2E Admin",
};

function keys(): StubKeys {
  if (!keysPath) throw new Error("E2E_AUTH_STUB_KEYS is not set");
  return loadStubKeys(keysPath);
}

async function signIn(
  context: BrowserContext,
  subject: SessionSubject,
  options: { ttlSeconds?: number; tamper?: boolean } = {},
): Promise<string> {
  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  const ttl = options.ttlSeconds ?? 3600;
  let token = signAccessToken(keys(), subject, ttl);

  if (options.tamper) {
    // Flip a character in the MIDDLE of the signature. The final base64url
    // character of an RSA signature carries only padding bits, so flipping it
    // can decode to the identical byte and leave a "tampered" token valid.
    const [header, payload, signature] = token.split(".");
    const middle = Math.floor(signature.length / 2);
    const original = signature[middle];
    const replacement = original === "A" ? "B" : "A";
    const tamperedSignature = `${signature.slice(0, middle)}${replacement}${signature.slice(middle + 1)}`;
    token = `${header}.${payload}.${tamperedSignature}`;
  }

  await context.addCookies(sessionCookies(supabaseUrl, appUrl, token, subject, ttl));
  return token;
}

// Denials redirect to an absolute NEXT_PUBLIC_BASE_URL origin, which is not the
// test host. Assert the redirect itself (status + Location) instead of following
// it, which is also a stronger assertion than ending up on the landing page.
async function expectSignInRedirect(
  response: { status(): number; headers(): Record<string, string> },
  nextPath: string,
) {
  expect([302, 307, 308]).toContain(response.status());
  const location = response.headers()["location"];
  expect(location).toBeTruthy();
  const redirect = new URL(location!);
  expect(redirect.searchParams.get("auth")).toBe("required");
  expect(redirect.searchParams.get("next")).toBe(nextPath);
}

test.describe("authentication boundary (real JWT verification)", () => {
  test.skip(
    !enabled,
    "Set E2E_AUTH_STUB=1, E2E_AUTH_STUB_KEYS and NEXT_PUBLIC_SUPABASE_URL with the auth stub running.",
  );

  test("anonymous requests to a protected page are sent to sign-in", async ({ request }) => {
    const response = await request.get("/guest", { maxRedirects: 0 });
    expectSignInRedirect(response, "/guest");
  });

  test("a signed-in customer reaches the guest area", async ({ page, context }) => {
    await signIn(context, CUSTOMER);
    const response = await page.goto("/guest");
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/guest");
  });

  test("a signed-in customer is denied the admin area", async ({ context }) => {
    await signIn(context, CUSTOMER);
    const response = await context.request.get("/admin", { maxRedirects: 0 });
    expectSignInRedirect(response, "/admin");
  });

  test("an admin claim reaches the admin area", async ({ page, context }) => {
    await signIn(context, ADMIN);
    const response = await page.goto("/admin");
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe("/admin");
  });

  test("a forged signature is rejected", async ({ context }) => {
    await signIn(context, CUSTOMER, { tamper: true });
    const response = await context.request.get("/guest", { maxRedirects: 0 });
    expectSignInRedirect(response, "/guest");
  });

  test("an expired token is rejected", async ({ context }) => {
    await signIn(context, CUSTOMER, { ttlSeconds: -60 });
    const response = await context.request.get("/guest", { maxRedirects: 0 });
    expectSignInRedirect(response, "/guest");
  });

  test("an authenticated request mirrors the profile into Postgres", async ({ context }) => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert the profile mirror.");
    await signIn(context, CUSTOMER);
    // /api/notifications calls requireAuth() -> ensureUserRow(): the write path
    // every booking/lead foreign key depends on.
    const response = await context.request.get("/api/notifications");
    expect(response.status()).toBe(200);

    const sql = postgres(databaseUrl!, { max: 1, prepare: false });
    try {
      const rows = await sql<{ id: string; email: string | null; supabase_uid: string | null; role: string }[]>`
        SELECT id, email, supabase_uid, role FROM public.users WHERE id = ${CUSTOMER.sub}
      `;
      expect(rows).toHaveLength(1);
      expect(rows[0]?.email).toBe(CUSTOMER.email);
      // Identity invariant: the canonical uid is recorded verbatim.
      expect(rows[0]?.supabase_uid).toBe(CUSTOMER.sub);
      expect(rows[0]?.role).toBe("customer");
    } finally {
      await sql.end();
    }
  });

  test("an admin API accepts the admin session and rejects anonymous callers", async ({
    context,
    request,
  }) => {
    const anonymous = await request.get("/api/admin/leads");
    expect([401, 403]).toContain(anonymous.status());

    await signIn(context, ADMIN);
    const authorized = await context.request.get("/api/admin/leads");
    expect(authorized.status()).toBe(200);
  });
});
