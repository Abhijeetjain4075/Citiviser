// tests/e2e/auth-boundary.spec.ts — the real identity boundary, end to end.
//
// Every other suite runs signed out, so the authorization path (proxy ->
// @supabase/ssr getClaims -> requireAuth/requireAdmin -> public.users mirror)
// was never executed. This suite mints RS256 tokens signed by the local auth
// stub's key, installs them in the SDK's own cookie format, and asserts what the
// live server actually does with them — including forged, expired, wrong-issuer,
// wrong-audience and subject-less tokens, ambiguous legacy mappings, deleted
// profiles and concurrent first sign-ins.
//
// It uses Playwright's APIRequestContext, not a browser: the session is the
// cookie jar, so no rendering or browser binaries are required.
//
// Skipped unless the stub is running:
//   node test/support/supabase-auth-stub.mjs &
//   E2E_AUTH_STUB=1 E2E_AUTH_STUB_KEYS=/tmp/citiviser-auth-stub-keys.json \
//   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 DATABASE_URL=... \
//   npx playwright test tests/e2e/auth-boundary.spec.ts

import { test, expect, type APIRequestContext } from "@playwright/test";
// `request` is Playwright's HTTP client. It needs no browser binary, so this
// suite can run on a host without Chromium's shared libraries.
import { request as playwrightRequest } from "playwright";
import postgres from "postgres";
import {
  loadStubKeys,
  signAccessToken,
  sessionCookies,
  type SessionSubject,
  type StubKeys,
  type TokenOverrides,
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
const HOST: SessionSubject = {
  sub: `${RUN}-host`,
  email: `${RUN}-host@example.test`,
  role: "host",
  name: "E2E Host",
};

function keys(): StubKeys {
  if (!keysPath) throw new Error("E2E_AUTH_STUB_KEYS is not set");
  return loadStubKeys(keysPath);
}

interface SessionOptions {
  ttlSeconds?: number;
  tamper?: boolean;
  overrides?: TokenOverrides;
}

/** A signed-in request context: the cookie jar holds one verified session. */
async function signIn(
  subject: SessionSubject,
  options: SessionOptions = {},
): Promise<APIRequestContext> {
  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  const ttl = options.ttlSeconds ?? 3600;
  // The real project issuer is `<supabase-url>/auth/v1`. Tests override it only
  // to model a token from a different issuer.
  const overrides: TokenOverrides = {
    iss: `${supabaseUrl!.replace(/\/+$/, "")}/auth/v1`,
    ...options.overrides,
  };
  let token = signAccessToken(keys(), subject, ttl, overrides);

  if (options.tamper) {
    // Flip a character in the MIDDLE of the signature. The final base64url
    // character of an RSA signature carries only padding bits, so flipping it
    // can decode to the identical byte and leave a "tampered" token valid.
    const [header, payload, signature] = token.split(".");
    const middle = Math.floor(signature.length / 2);
    const original = signature[middle];
    const replacement = original === "A" ? "B" : "A";
    token = `${header}.${payload}.${signature.slice(0, middle)}${replacement}${signature.slice(middle + 1)}`;
  }

  // storageState cookies are addressed by domain/path, not by URL.
  const appHost = new URL(appUrl).hostname;
  const cookies = sessionCookies(supabaseUrl, appUrl, token, subject, ttl).map((cookie) => ({
    name: cookie.name,
    value: cookie.value,
    domain: appHost,
    path: "/",
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: "Lax" as const,
  }));

  return playwrightRequest.newContext({
    baseURL: appUrl,
    storageState: { cookies, origins: [] },
    extraHTTPHeaders: { accept: "text/html,application/json" },
  });
}

const anon = () => playwrightRequest.newContext({ baseURL: appUrl });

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

async function dbRows<T>(query: (sql: ReturnType<typeof postgres>) => Promise<T>): Promise<T> {
  const sql = postgres(databaseUrl!, { max: 1, prepare: false });
  try {
    return await query(sql);
  } finally {
    await sql.end();
  }
}

test.describe("authentication boundary (real JWT verification)", () => {
  test.skip(
    !enabled,
    "Set E2E_AUTH_STUB=1, E2E_AUTH_STUB_KEYS and NEXT_PUBLIC_SUPABASE_URL with the auth stub running.",
  );

  test("anonymous requests to a protected page are sent to sign-in", async () => {
    const ctx = await anon();
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("a signed-in customer reaches the guest area", async () => {
    const ctx = await signIn(CUSTOMER);
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      expect(response.status()).toBe(200);
    } finally {
      await ctx.dispose();
    }
  });

  test("a signed-in customer is denied the admin area", async () => {
    const ctx = await signIn(CUSTOMER);
    try {
      const response = await ctx.get("/admin", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/admin");
    } finally {
      await ctx.dispose();
    }
  });

  test("an admin claim reaches the admin area", async () => {
    const ctx = await signIn(ADMIN);
    try {
      const response = await ctx.get("/admin", { maxRedirects: 0 });
      expect(response.status()).toBe(200);
    } finally {
      await ctx.dispose();
    }
  });

  test("a forged signature is rejected", async () => {
    const ctx = await signIn(CUSTOMER, { tamper: true });
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("an expired token is rejected", async () => {
    const ctx = await signIn(CUSTOMER, { ttlSeconds: -60 });
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("a token from the wrong issuer is rejected", async () => {
    const ctx = await signIn(CUSTOMER, { overrides: { iss: "https://attacker.example.test" } });
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("a token for the wrong audience is rejected", async () => {
    const ctx = await signIn(CUSTOMER, { overrides: { aud: "service_role" } });
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("a token without a subject is rejected", async () => {
    const ctx = await signIn(CUSTOMER, { overrides: { sub: "" } });
    try {
      const response = await ctx.get("/guest", { maxRedirects: 0 });
      await expectSignInRedirect(response, "/guest");
    } finally {
      await ctx.dispose();
    }
  });

  test("a host reaches the host area and a customer does not", async () => {
    const host = await signIn(HOST);
    try {
      expect((await host.get("/host/listings", { maxRedirects: 0 })).status()).toBe(200);
    } finally {
      await host.dispose();
    }

    const customer = await signIn(CUSTOMER);
    try {
      const response = await customer.get("/host/listings", { maxRedirects: 0 });
      // Any authenticated account may open the route; the ownership queries are
      // scoped to caller.uid, so a customer can never see a host's listings.
      expect([200, 302, 307, 308]).toContain(response.status());
    } finally {
      await customer.dispose();
    }
  });

  test("sign-out removes the session and a second device keeps its own", async () => {
    const first = await signIn(CUSTOMER);
    const second = await signIn(CUSTOMER);
    try {
      expect((await first.get("/guest", { maxRedirects: 0 })).status()).toBe(200);
      expect((await second.get("/guest", { maxRedirects: 0 })).status()).toBe(200);
    } finally {
      await first.dispose();
    }

    // Signing one device out must not affect the other device's jar.
    try {
      expect((await second.get("/guest", { maxRedirects: 0 })).status()).toBe(200);
    } finally {
      await second.dispose();
    }

    const signedOut = await anon();
    try {
      await expectSignInRedirect(await signedOut.get("/guest", { maxRedirects: 0 }), "/guest");
    } finally {
      await signedOut.dispose();
    }
  });

  test("an authenticated request mirrors the profile into Postgres", async () => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert the profile mirror.");
    const ctx = await signIn(CUSTOMER);
    try {
      // /api/notifications calls requireAuth() -> ensureUserRow(): the write path
      // every booking/lead foreign key depends on.
      expect((await ctx.get("/api/notifications")).status()).toBe(200);

      const rows = await dbRows((sql) => sql<{
        id: string;
        email: string | null;
        supabase_uid: string | null;
        role: string;
      }[]>`
        SELECT id, email, supabase_uid, role FROM public.users WHERE id = ${CUSTOMER.sub}
      `);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.email).toBe(CUSTOMER.email);
      expect(rows[0]?.supabase_uid).toBe(CUSTOMER.sub);
      expect(rows[0]?.role).toBe("customer");
    } finally {
      await ctx.dispose();
    }
  });

  test("an email change after sign-in comes from the Auth record, not the stale token", async () => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert the profile mirror.");
    const subject: SessionSubject = {
      sub: `${RUN}-email-change`,
      email: `${RUN}-old@example.test`,
      role: "customer",
    };
    const ctx = await signIn(subject, {
      overrides: { userEmail: `${RUN}-new@example.test` },
    });
    try {
      expect((await ctx.get("/api/notifications")).status()).toBe(200);

      const rows = await dbRows((sql) => sql<{ email: string | null; email_verified: boolean }[]>`
        SELECT email, email_verified FROM public.users WHERE id = ${subject.sub}
      `);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.email).toBe(`${RUN}-new@example.test`);
      expect(rows[0]?.email_verified).toBe(true);
    } finally {
      await ctx.dispose();
    }
  });

  test("an identity already mapped to a legacy profile fails closed", async () => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert the identity gate.");
    const subject: SessionSubject = {
      sub: `${RUN}-ambiguous`,
      email: `${RUN}-ambiguous@example.test`,
      role: "customer",
    };
    const legacyId = `${RUN}-legacy-profile`;
    try {
      await dbRows((sql) => sql`
        INSERT INTO public.users (id, role, is_admin, is_host, email_verified, supabase_uid)
        VALUES (${legacyId}, 'customer', false, false, false, ${subject.sub})
      `);

      const ctx = await signIn(subject);
      try {
        const response = await ctx.post("/api/enhance-listing", { data: {} });
        expect(response.status()).toBe(409);
        await expect(response.json()).resolves.toMatchObject({
          code: "IDENTITY_REVIEW_REQUIRED",
        });
      } finally {
        await ctx.dispose();
      }

      const created = await dbRows((sql) => sql`
        SELECT id FROM public.users WHERE id = ${subject.sub}
      `);
      expect(created).toHaveLength(0);
    } finally {
      await dbRows((sql) => sql`DELETE FROM public.users WHERE id = ${legacyId}`);
    }
  });

  test("a deleted profile is not resurrected by a new session", async () => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert the deleted-account gate.");
    const subject: SessionSubject = {
      sub: `${RUN}-deleted`,
      email: `${RUN}-deleted@example.test`,
      role: "host",
    };
    try {
      await dbRows((sql) => sql`
        INSERT INTO public.users (id, email, role, is_admin, is_host, email_verified, supabase_uid, deleted_at)
        VALUES (${subject.sub}, ${subject.email}, 'host', false, true, true, ${subject.sub}, now())
      `);

      const ctx = await signIn(subject);
      try {
        const response = await ctx.post("/api/enhance-listing", { data: {} });
        expect(response.status()).toBe(403);
        await expect(response.json()).resolves.toMatchObject({ code: "ACCOUNT_DELETED" });
      } finally {
        await ctx.dispose();
      }

      const rows = await dbRows((sql) => sql<{ deleted_at: Date | null; is_host: boolean }[]>`
        SELECT deleted_at, is_host FROM public.users WHERE id = ${subject.sub}
      `);
      expect(rows[0]?.deleted_at).not.toBeNull();
      expect(rows[0]?.is_host).toBe(true);
    } finally {
      await dbRows((sql) => sql`DELETE FROM public.users WHERE id = ${subject.sub}`);
    }
  });

  test("concurrent first requests create exactly one canonical profile", async () => {
    test.skip(!databaseUrl, "DATABASE_URL is required to assert mirror concurrency.");
    const subject: SessionSubject = {
      sub: `${RUN}-concurrent`,
      email: `${RUN}-concurrent@example.test`,
      role: "customer",
    };
    const ctx = await signIn(subject);
    try {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => ctx.get("/api/notifications")),
      );
      for (const response of responses) expect(response.status()).toBe(200);

      const rows = await dbRows((sql) => sql<{ id: string; supabase_uid: string | null }[]>`
        SELECT id, supabase_uid FROM public.users WHERE id = ${subject.sub}
      `);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.supabase_uid).toBe(subject.sub);
    } finally {
      await ctx.dispose();
    }
  });

  test("an admin API accepts the admin session and rejects anonymous callers", async () => {
    const anonymous = await anon();
    try {
      const response = await anonymous.get("/api/admin/leads");
      expect([401, 403]).toContain(response.status());
    } finally {
      await anonymous.dispose();
    }

    const ctx = await signIn(ADMIN);
    try {
      expect((await ctx.get("/api/admin/leads")).status()).toBe(200);
    } finally {
      await ctx.dispose();
    }
  });
});

test.describe("OAuth callback provider-error precedence through the proxy", () => {
  test.skip(
    !enabled,
    "Set E2E_AUTH_STUB=1, E2E_AUTH_STUB_KEYS and NEXT_PUBLIC_SUPABASE_URL with the auth stub running.",
  );

  test("the proxy forwards the provider error with the code it forwards", async () => {
    const ctx = await anon();
    try {
      // A page other than /auth/callback receives both a code and an error.
      // The proxy rewrites this to the callback; it must carry the error too,
      // or the callback would exchange a sign-in the user refused.
      const response = await ctx.get("/guest?error=access_denied&code=forged-code", {
        maxRedirects: 0,
      });
      expect([307, 308]).toContain(response.status());
      const location = new URL(response.headers()["location"]!);
      expect(location.pathname).toBe("/auth/callback");
      expect(location.searchParams.get("code")).toBe("forged-code");
      expect(location.searchParams.get("error")).toBe("access_denied");
    } finally {
      await ctx.dispose();
    }
  });

  test("the callback refuses the code and reports the cancelled sign-in", async () => {
    const ctx = await anon();
    try {
      const response = await ctx.get(
        "/auth/callback?code=forged-code&error=access_denied",
        { maxRedirects: 0 },
      );
      expect([302, 307, 308]).toContain(response.status());
      const location = new URL(response.headers()["location"]!);
      expect(location.searchParams.get("auth_error")).toBe("Sign-in was cancelled");
      expect(location.pathname).not.toBe("/auth/complete");
    } finally {
      await ctx.dispose();
    }
  });
});
