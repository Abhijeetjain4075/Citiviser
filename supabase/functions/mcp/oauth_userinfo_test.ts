import { assert, assertEquals } from "@std/assert";
import { fetchOAuthUserInfo } from "./oauth_userinfo.ts";

const baseArgs = {
  issuer: "https://rbvwlvvnznndtrmlrxeb.supabase.co/auth/v1",
  apiKey: "sb_publishable_test",
  accessToken: "test-access-token",
  expectedSub: "11111111-2222-4333-8444-555555555555",
};

Deno.test("OAuth UserInfo uses the OAuth-client endpoint and validates the subject", async () => {
  let requestedUrl = "";
  let requestedHeaders: Headers | null = null;

  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async (input, init) => {
      requestedUrl = String(input);
      requestedHeaders = new Headers(init?.headers);
      return new Response(
        JSON.stringify({
          sub: baseArgs.expectedSub,
          email: "host@example.com",
          email_verified: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    },
  });

  assertEquals(
    requestedUrl,
    "https://rbvwlvvnznndtrmlrxeb.supabase.co/auth/v1/oauth/userinfo",
  );
  assertEquals(
    requestedHeaders?.get("authorization"),
    "Bearer test-access-token",
  );
  assertEquals(requestedHeaders?.get("apikey"), "sb_publishable_test");
  assertEquals(result, {
    ok: true,
    userInfo: {
      sub: baseArgs.expectedSub,
      email: "host@example.com",
      emailVerified: true,
    },
  });
});

Deno.test("OAuth UserInfo remains usable without the optional email scope", async () => {
  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () =>
      new Response(JSON.stringify({ sub: baseArgs.expectedSub }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  });

  assertEquals(result, {
    ok: true,
    userInfo: {
      sub: baseArgs.expectedSub,
      email: null,
      emailVerified: false,
    },
  });
});

Deno.test("OAuth UserInfo rejects a subject that differs from the verified JWT", async () => {
  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () =>
      new Response(
        JSON.stringify({
          sub: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
          email: "host@example.com",
          email_verified: true,
        }),
        { status: 200 },
      ),
  });

  assertEquals(result, { ok: false, kind: "unauthorized" });
});

Deno.test("OAuth UserInfo classifies authentication and service failures separately", async () => {
  const unauthorized = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () => new Response("unauthorized", { status: 401 }),
  });
  const unavailable = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () => new Response("unavailable", { status: 503 }),
  });

  assertEquals(unauthorized, { ok: false, kind: "unauthorized" });
  assertEquals(unavailable, { ok: false, kind: "unavailable" });
});

Deno.test("OAuth UserInfo refuses non-Supabase remote issuers before making a request", async () => {
  let fetchCalled = false;
  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    issuer: "https://attacker.example/auth/v1",
    fetcher: async () => {
      fetchCalled = true;
      return new Response("unexpected", { status: 200 });
    },
  });

  assertEquals(result, { ok: false, kind: "unavailable" });
  assertEquals(fetchCalled, false);
});

Deno.test("OAuth UserInfo rejects malformed email claims", async () => {
  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () =>
      new Response(
        JSON.stringify({
          sub: baseArgs.expectedSub,
          email: 42,
          email_verified: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  });

  assertEquals(result, { ok: false, kind: "unauthorized" });
});

Deno.test("OAuth UserInfo only marks an email verified when an email is present", async () => {
  const result = await fetchOAuthUserInfo({
    ...baseArgs,
    fetcher: async () =>
      new Response(
        JSON.stringify({
          sub: baseArgs.expectedSub,
          email_verified: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  });

  assert(result.ok);
  if (result.ok) {
    assertEquals(result.userInfo.email, null);
    assertEquals(result.userInfo.emailVerified, false);
  }
});
