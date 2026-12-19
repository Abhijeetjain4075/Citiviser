import { describe, expect, it } from "vitest";
import {
  describeOAuthScope,
  displayRawOAuthScopeRequest,
  hasOnlySupportedMcpOAuthScopes,
  hasRequiredMcpOAuthScopes,
  isAllowedMcpOAuthScopeRequest,
  isAllowedOAuthConsentApproval,
  isMcpOAuthApprovalEnabled,
  isOAuthRedirectResponseForRegisteredUri,
  isSafeOAuthRedirectUrl,
  normalizeOAuthGrant,
  parseRequestedOAuthScopes,
  revokeOAuthGrantWithAccessToken,
  sanitizeOAuthClientName,
} from "./oauthConsent";

describe("MCP OAuth approval feature gate", () => {
  it("remains disabled for unset, empty, truthy non-string, and non-exact values", () => {
    expect(isMcpOAuthApprovalEnabled(undefined)).toBe(false);
    expect(isMcpOAuthApprovalEnabled(null)).toBe(false);
    expect(isMcpOAuthApprovalEnabled(true)).toBe(false);
    expect(isMcpOAuthApprovalEnabled("TRUE")).toBe(false);
    expect(isMcpOAuthApprovalEnabled("1")).toBe(false);
    expect(isMcpOAuthApprovalEnabled("false")).toBe(false);
  });

  it("enables only on the explicit server-controlled true value", () => {
    expect(isMcpOAuthApprovalEnabled("true")).toBe(true);
  });
});

describe("parseRequestedOAuthScopes", () => {
  it("parses, validates and deduplicates a scope list", () => {
    expect(parseRequestedOAuthScopes("openid offline_access openid")).toEqual([
      "openid",
      "offline_access",
    ]);
  });

  it("rejects malformed, oversized and non-string input as a whole", () => {
    expect(parseRequestedOAuthScopes(null)).toEqual([]);
    expect(parseRequestedOAuthScopes("email bad/scope")).toEqual([]);
    expect(parseRequestedOAuthScopes("x".repeat(2049))).toEqual([]);
  });

  it("rejects rather than truncates a scope list that exceeds the limit", () => {
    const scopes = Array.from({ length: 40 }, (_, i) => `scope_${i}`).join(" ");
    expect(parseRequestedOAuthScopes(scopes)).toEqual([]);
  });
});

describe("describeOAuthScope", () => {
  it("explains the scopes used by Citiviser MCP", () => {
    expect(describeOAuthScope("openid")).toContain("Citiviser account");
    expect(describeOAuthScope("offline_access")).toContain("renew its access token");
  });

  it("does not hide unknown scopes", () => {
    expect(describeOAuthScope("custom_permission")).toContain("Additional permission");
  });
});

describe("isSafeOAuthRedirectUrl", () => {
  it("allows HTTPS client callbacks", () => {
    expect(isSafeOAuthRedirectUrl("https://chatgpt.com/connector/callback?code=abc")).toBe(true);
  });

  it("rejects insecure remote redirects, credentials, and script schemes", () => {
    expect(isSafeOAuthRedirectUrl("http://attacker.example/callback", true)).toBe(false);
    expect(isSafeOAuthRedirectUrl("https://user:password@example.com/callback")).toBe(false);
    expect(isSafeOAuthRedirectUrl("javascript:alert(1)")).toBe(false);
  });

  it("allows localhost HTTP only for explicit local development", () => {
    expect(isSafeOAuthRedirectUrl("http://localhost:3000/callback", true)).toBe(true);
    expect(isSafeOAuthRedirectUrl("http://localhost:3000/callback", false)).toBe(false);
    expect(isSafeOAuthRedirectUrl("http://127.0.0.1:8080/callback", true)).toBe(true);
  });
});


describe("MCP OAuth scope policy", () => {
  it("requires OpenID identity and offline refresh support", () => {
    expect(hasRequiredMcpOAuthScopes(["openid", "offline_access"])).toBe(true);
    expect(hasRequiredMcpOAuthScopes(["openid"])).toBe(false);
    expect(hasRequiredMcpOAuthScopes(["offline_access"])).toBe(false);
  });

  it("accepts the OIDC scopes advertised by Citiviser's live Supabase issuer", () => {
    const chatGptOidcScopes = ["openid", "email", "profile", "offline_access"];
    expect(hasRequiredMcpOAuthScopes(chatGptOidcScopes)).toBe(true);
    expect(hasOnlySupportedMcpOAuthScopes(chatGptOidcScopes)).toBe(true);
    expect(isAllowedMcpOAuthScopeRequest(chatGptOidcScopes.join(" "))).toBe(true);
  });

  it("rejects the advertised phone scope because MCP does not need it", () => {
    const scopes = ["openid", "email", "profile", "phone", "offline_access"];
    expect(hasOnlySupportedMcpOAuthScopes(scopes)).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest(scopes.join(" "))).toBe(false);
  });

  it("fails closed for unadvertised or privileged scope requests", () => {
    expect(hasOnlySupportedMcpOAuthScopes(["openid", "offline_access", "custom_admin"])).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest("openid offline_access custom_admin")).toBe(false);
  });
});


describe("isAllowedMcpOAuthScopeRequest", () => {
  it("accepts exactly the required, tested MCP scopes", () => {
    expect(isAllowedMcpOAuthScopeRequest("openid offline_access")).toBe(true);
    expect(isAllowedMcpOAuthScopeRequest("offline_access openid openid")).toBe(true);
  });

  it("fails closed for extra, malformed, missing, empty or oversized scope requests", () => {
    expect(isAllowedMcpOAuthScopeRequest("openid offline_access custom_admin")).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest("openid bad/scope offline_access")).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest("openid")).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest("")).toBe(false);
    expect(isAllowedMcpOAuthScopeRequest("x".repeat(2049))).toBe(false);
  });
});

describe("displayRawOAuthScopeRequest", () => {
  it("shows the original malformed scope request without silently dropping tokens", () => {
    expect(displayRawOAuthScopeRequest("openid email bad/scope"))
      .toBe("openid email bad/scope");
  });

  it("makes control characters visible and bounds oversized displays", () => {
    expect(displayRawOAuthScopeRequest("openid\nadmin"))
      .toBe("openid\\u000aadmin");
    expect(displayRawOAuthScopeRequest("x".repeat(2049)))
      .toContain("Display truncated at 2048 characters");
    expect(displayRawOAuthScopeRequest(null))
      .toBe("[Invalid non-string scope value]");
  });
});

describe("sanitizeOAuthClientName", () => {
  it("removes bidirectional overrides and invisible control characters", () => {
    expect(sanitizeOAuthClientName("Citi\u202Evis\u2066er"))
      .toBe("Citiviser");
    expect(sanitizeOAuthClientName("trusted\u0000 app"))
      .toBe("trusted app");
  });

  it("bounds untrusted client labels and handles invalid values", () => {
    expect(sanitizeOAuthClientName("x".repeat(150))).toHaveLength(120);
    expect(sanitizeOAuthClientName(null)).toBe("Unknown application");
    expect(sanitizeOAuthClientName("\u202E")).toBe("Unknown application");
  });
});

describe("normalizeOAuthGrant", () => {
  it("normalizes the pinned Supabase Auth 2.118.0 nested client shape", () => {
    expect(normalizeOAuthGrant({
      client: {
        id: "client-123",
        name: "Citiviser Test Client",
        uri: "https://example.test",
        logo_uri: "https://example.test/logo.png",
      },
      scopes: ["openid", "offline_access"],
      granted_at: "2026-11-03T10:00:00.000Z",
    })).toEqual({
      id: "client-123",
      client_id: "client-123",
      client_name: "Citiviser Test Client",
      scopes: ["openid", "offline_access"],
      created_at: "2026-11-03T10:00:00.000Z",
      updated_at: undefined,
    });
  });

  it("supports flattened rows without trusting malformed client labels", () => {
    expect(normalizeOAuthGrant({
      id: "grant-123",
      client_id: "client-456",
      client_name: "Trusted\u202EApp",
      scopes: ["openid", "offline_access", 12, "email"],
      created_at: "2026-11-02T10:00:00.000Z",
      updated_at: "2026-11-03T10:00:00.000Z",
    })).toEqual({
      id: "grant-123",
      client_id: "client-456",
      client_name: "TrustedApp",
      scopes: ["openid", "offline_access", "email"],
      created_at: "2026-11-02T10:00:00.000Z",
      updated_at: "2026-11-03T10:00:00.000Z",
    });
  });

  it("rejects invalid rows and bounds the scope list", () => {
    expect(normalizeOAuthGrant(null)).toBeNull();
    expect(normalizeOAuthGrant({ client: { name: "Missing ID" } })).toBeNull();
    expect(normalizeOAuthGrant({
      client: { id: "client-789", name: "Long scopes" },
      scopes: Array.from({ length: 40 }, (_, index) => "scope-" + index),
    })?.scopes).toHaveLength(32);
  });
});

describe("isAllowedOAuthConsentApproval", () => {
  it("requires the supported OIDC scopes and a safe callback before approval", () => {
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "https://chatgpt.com/connector/callback",
    )).toBe(true);
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "http://attacker.example/callback",
      true,
    )).toBe(false);
    expect(isAllowedOAuthConsentApproval(
      "openid email profile offline_access",
      "https://chatgpt.com/connector/callback",
    )).toBe(true);
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access custom_admin",
      "https://chatgpt.com/connector/callback",
    )).toBe(false);
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "http://localhost:3000/callback",
      true,
    )).toBe(true);
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "http://localhost:3000/callback",
      false,
    )).toBe(false);
  });

  it("rejects registered callback URIs with query strings or fragments", () => {
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "https://chatgpt.com/connector/callback?tenant=1",
    )).toBe(false);
    expect(isAllowedOAuthConsentApproval(
      "openid offline_access",
      "https://chatgpt.com/connector/callback#fragment",
    )).toBe(false);
  });
});

describe("revokeOAuthGrantWithAccessToken", () => {
  it("sends the captured user's bearer token to the Supabase Auth revocation route", async () => {
    let requestedUrl = "";
    let requestedInit: RequestInit | undefined;
    const fetchImpl: typeof fetch = async (input, init) => {
      requestedUrl = String(input);
      requestedInit = init;
      return new Response(null, { status: 204 });
    };

    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-ref.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";

    try {
      await revokeOAuthGrantWithAccessToken(
        "access-token-for-confirming-user",
        "client-id-123",
        fetchImpl,
      );
    } finally {
      if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      if (originalPublishableKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
      if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    }

    const headers = new Headers(requestedInit?.headers);
    expect(requestedUrl).toBe(
      "https://project-ref.supabase.co/auth/v1/user/oauth/grants?client_id=client-id-123",
    );
    expect(requestedInit?.method).toBe("DELETE");
    expect(headers.get("apikey")).toBe("sb_publishable_test_key");
    expect(headers.get("authorization")).toBe(
      "Bearer access-token-for-confirming-user",
    );
  });

  it("rejects unsafe project URLs and malformed client identifiers", async () => {
    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "key";

    try {
      process.env.NEXT_PUBLIC_SUPABASE_URL = "http://attacker.example";
      await expect(revokeOAuthGrantWithAccessToken(
        "token",
        "client",
      )).rejects.toThrow("HTTPS");

      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-ref.supabase.co";
      await expect(revokeOAuthGrantWithAccessToken(
        "token",
        " ",
      )).rejects.toThrow("client identifier");
    } finally {
      if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      if (originalPublishableKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
      if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    }
  });

  it("reports Auth failures without exposing bearer tokens", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response("unauthorized", { status: 401 });

    const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const originalPublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const originalAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://project-ref.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key";
    try {
      await expect(revokeOAuthGrantWithAccessToken(
        "secret-bearer-token",
        "client-id-123",
        fetchImpl,
      )).rejects.toThrow("could not revoke");
    } finally {
      if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
      if (originalPublishableKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = originalPublishableKey;
      if (originalAnonKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalAnonKey;
    }
  });
});


describe("isOAuthRedirectResponseForRegisteredUri", () => {
  const registered = "https://chatgpt.com/connector/callback";

  it("allows the registered HTTPS callback with OAuth response parameters", () => {
    expect(isOAuthRedirectResponseForRegisteredUri(
      "https://chatgpt.com/connector/callback?code=one-time-code&state=csrf-state",
      registered,
    )).toBe(true);
    expect(isOAuthRedirectResponseForRegisteredUri(
      "https://chatgpt.com/connector/callback?error=access_denied&state=csrf-state",
      registered,
    )).toBe(true);
  });

  it("rejects a different HTTPS origin or callback path", () => {
    expect(isOAuthRedirectResponseForRegisteredUri(
      "https://attacker.example/connector/callback?code=one-time-code",
      registered,
    )).toBe(false);
    expect(isOAuthRedirectResponseForRegisteredUri(
      "https://chatgpt.com/other/callback?code=one-time-code",
      registered,
    )).toBe(false);
  });

  it("rejects missing, empty, duplicate, or ambiguous OAuth response parameters", () => {
    const invalidRedirects = [
      "https://chatgpt.com/connector/callback",
      "https://chatgpt.com/connector/callback?code=",
      "https://chatgpt.com/connector/callback?code=first&code=second",
      "https://chatgpt.com/connector/callback?code=abc&error=access_denied",
      "https://chatgpt.com/connector/callback?error=",
      "https://chatgpt.com/connector/callback?error=access_denied&error=server_error",
      "https://chatgpt.com/connector/callback?error_description=denied",
      "https://chatgpt.com/connector/callback?code=abc&state=one&state=two",
      "https://chatgpt.com/connector/callback?code=abc&state=",
    ];

    for (const redirect of invalidRedirects) {
      expect(isOAuthRedirectResponseForRegisteredUri(redirect, registered))
        .toBe(false);
    }
  });

  it("rejects fragments and redirects that downgrade registered HTTPS", () => {
    expect(isOAuthRedirectResponseForRegisteredUri(
      "https://chatgpt.com/connector/callback#access_token=secret",
      registered,
    )).toBe(false);
    expect(isOAuthRedirectResponseForRegisteredUri(
      "http://chatgpt.com/connector/callback?code=one-time-code",
      registered,
      true,
    )).toBe(false);
  });

  it("supports explicit loopback callbacks only when local development is enabled", () => {
    expect(isOAuthRedirectResponseForRegisteredUri(
      "http://127.0.0.1:6274/callback?code=one-time-code&state=csrf-state",
      "http://127.0.0.1:6274/callback",
      true,
    )).toBe(true);
    expect(isOAuthRedirectResponseForRegisteredUri(
      "http://127.0.0.1:6274/callback?code=one-time-code",
      "http://127.0.0.1:6274/callback",
      false,
    )).toBe(false);
  });
});
