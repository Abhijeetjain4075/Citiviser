import { describe, expect, it } from "vitest";
import { acceptsSessionClaims, expectedIssuer } from "./claims";

const PROJECT = "https://ckdcdelruphylesnmwjv.supabase.co";
const NOW = 1_800_000_000;

function claims(overrides: Record<string, unknown> = {}) {
  return {
    sub: "6f1f0f8e-0000-4000-8000-000000000001",
    iss: `${PROJECT}/auth/v1`,
    aud: "authenticated",
    role: "authenticated",
    exp: NOW + 3600,
    iat: NOW - 10,
    email: "person@example.test",
    ...overrides,
  };
}

describe("session access-token claims", () => {
  it("derives the expected issuer from the configured project URL", () => {
    expect(expectedIssuer(PROJECT)).toBe(`${PROJECT}/auth/v1`);
    expect(expectedIssuer(`${PROJECT}/`)).toBe(`${PROJECT}/auth/v1`);
    expect(expectedIssuer(" http://127.0.0.1:54321 ")).toBe("http://127.0.0.1:54321/auth/v1");
  });

  it("accepts a live token from this project for this application", () => {
    expect(acceptsSessionClaims(claims(), PROJECT, NOW)).toBe(true);
    expect(acceptsSessionClaims(claims({ aud: ["authenticated"] }), PROJECT, NOW)).toBe(true);
  });

  it("rejects a token issued by a different project", () => {
    expect(acceptsSessionClaims(
      claims({ iss: "https://attacker.supabase.co/auth/v1" }),
      PROJECT,
      NOW,
    )).toBe(false);
    // A public project URL is not itself an issuer.
    expect(acceptsSessionClaims(claims({ iss: PROJECT }), PROJECT, NOW)).toBe(false);
  });

  it("rejects a token whose audience is a different service", () => {
    expect(acceptsSessionClaims(claims({ aud: "service_role" }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ aud: "https://mcp.example.test" }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ aud: ["other", "service_role"] }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ aud: undefined }), PROJECT, NOW)).toBe(false);
  });

  it("rejects a token without a usable subject", () => {
    expect(acceptsSessionClaims(claims({ sub: "" }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ sub: "   " }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ sub: undefined }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ sub: 42 }), PROJECT, NOW)).toBe(false);
  });

  it("rejects an expired or non-numeric expiry", () => {
    expect(acceptsSessionClaims(claims({ exp: NOW - 6 }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ exp: NOW - 4 }), PROJECT, NOW)).toBe(true);
    expect(acceptsSessionClaims(claims({ exp: "1800003600" }), PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(claims({ exp: undefined }), PROJECT, NOW)).toBe(false);
  });

  it("rejects a missing or malformed claim set", () => {
    expect(acceptsSessionClaims(null, PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims(undefined, PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims("token", PROJECT, NOW)).toBe(false);
    expect(acceptsSessionClaims({}, PROJECT, NOW)).toBe(false);
  });
});
