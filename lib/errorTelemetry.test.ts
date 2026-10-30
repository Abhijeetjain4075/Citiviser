import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hashTelemetryIp,
  sanitizeTelemetryPath,
  sanitizeTelemetryText,
} from "./errorTelemetry";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("error telemetry privacy controls", () => {
  it("redacts email addresses, Indian phone numbers and bearer credentials", () => {
    const result = sanitizeTelemetryText(
      "Failed for person@example.test; call 9876543210; Authorization: Bearer secret-token",
      500,
    );
    expect(result).toContain("[REDACTED_EMAIL]");
    expect(result).toContain("[REDACTED_PHONE]");
    expect(result).toContain("Bearer [REDACTED]");
    expect(result).not.toContain("person@example.test");
    expect(result).not.toContain("9876543210");
    expect(result).not.toContain("secret-token");
  });

  it("preserves a redacted Bearer scheme and redacts non-Bearer Authorization headers", () => {
    expect(sanitizeTelemetryText("Authorization: Bearer secret-token", 200))
      .toBe("Authorization: Bearer [REDACTED]");
    expect(sanitizeTelemetryText("Authorization: Basic secret-token", 200))
      .toBe("Authorization: [REDACTED]");
    expect(sanitizeTelemetryText("Authorization: Token abc123; request failed", 200))
      .toBe("Authorization: [REDACTED]; request failed");
  });

  it("removes query strings and fragments from telemetry URLs", () => {
    expect(
      sanitizeTelemetryPath("https://citiviser.test/guest?access_token=secret#private"),
    ).toBe("/guest");
    expect(sanitizeTelemetryPath("/guest?email=person@example.test")).toBe("/guest");
  });

  it("bounds telemetry text and removes control characters", () => {
    expect(sanitizeTelemetryText("first\u0000second", 8)).toBe("first se");
    expect(sanitizeTelemetryText("more than the allowed length", 4)).toBe("more");
  });

  it("does not store a plain or unkeyed IP digest when no secret is configured", () => {
    vi.stubEnv("ERROR_LOG_IP_HMAC_SECRET", "");
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "rate-limit-key-must-not-be-used");
    vi.stubEnv("DATABASE_URL", "postgres://must-not-be-used");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "must-not-be-used");
    expect(hashTelemetryIp("203.0.113.40")).toBeNull();
  });

  it("produces a stable keyed HMAC and changes it when the secret changes", () => {
    vi.stubEnv("ERROR_LOG_IP_HMAC_SECRET", "first-test-secret");
    const first = hashTelemetryIp("203.0.113.40");
    expect(first).toMatch(/^hmac:[a-f0-9]{32}$/);
    expect(hashTelemetryIp("203.0.113.40")).toBe(first);

    vi.stubEnv("ERROR_LOG_IP_HMAC_SECRET", "second-test-secret");
    expect(hashTelemetryIp("203.0.113.40")).not.toBe(first);
  });
});
