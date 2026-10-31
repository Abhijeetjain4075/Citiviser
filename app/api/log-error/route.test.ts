import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  createErrorLog: vi.fn(),
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/db/repo/notifications", () => ({ createErrorLog: mocks.createErrorLog }));
vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { POST } from "./route";

function request(body: string, headers: Record<string, string> = {
  "content-type": "application/json",
  "user-agent": "CitiviserTest/1.0",
  referer: "https://citiviser.test/page",
}) {
  return new Request("https://citiviser.test/api/log-error", {
    method: "POST",
    headers,
    body,
  }) as unknown as NextRequest;
}

describe("POST /api/log-error", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ERROR_LOG_IP_HMAC_SECRET", "test-error-log-hmac-secret");
    mocks.createErrorLog.mockResolvedValue(undefined);
    mocks.checkRateLimit.mockResolvedValue({ allowed: true });
    mocks.getClientIP.mockReturnValue("203.0.113.40");
  });

  it("validates input fields and never attributes an unauthenticated report to a client-supplied UID", async () => {
    const response = await POST(request(JSON.stringify({
      uid: "victim-account-uid",
      message: "A client-side rendering error",
      stack: "Error: test",
      category: "ui",
      url: "https://citiviser.test/page",
      time: new Date().toISOString(),
      retryAttempt: 1,
    })));

    expect(response.status).toBe(200);
    expect(mocks.createErrorLog).toHaveBeenCalledWith(expect.objectContaining({
      message: "A client-side rendering error",
      category: "ui",
      userId: null,
      ip: expect.stringMatching(/^hmac:/),
    }));
    expect(JSON.stringify(mocks.createErrorLog.mock.calls[0][0])).not.toContain("victim-account-uid");
  });

  it("rejects malformed JSON", async () => {
    const response = await POST(request("{malformed"));

    expect(response.status).toBe(400);
    expect(mocks.createErrorLog).not.toHaveBeenCalled();
  });

  it("rejects invalid field types", async () => {
    const response = await POST(request(JSON.stringify({ message: { text: "bad" } })));

    expect(response.status).toBe(400);
    expect(mocks.createErrorLog).not.toHaveBeenCalled();
  });

  it("rejects unsupported categories through the schema instead of silently trusting them", async () => {
    const response = await POST(request(JSON.stringify({
      message: "test",
      category: "admin-secret",
    })));

    expect(response.status).toBe(400);
    expect(mocks.createErrorLog).not.toHaveBeenCalled();
  });

  it("drops telemetry when the rate-limit backend is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });

    const response = await POST(request(JSON.stringify({ message: "test" })));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: false, dropped: true });
    expect(mocks.createErrorLog).not.toHaveBeenCalled();
  });

  it("rejects non-JSON content types before writing", async () => {
    const response = await POST(request(JSON.stringify({ message: "test" }), {
      "content-type": "text/plain",
    }));

    expect(response.status).toBe(415);
    expect(mocks.createErrorLog).not.toHaveBeenCalled();
  });

  it("redacts personal data and strips URL query strings before persistence", async () => {
    const response = await POST(request(JSON.stringify({
      message: "Failure for person@example.test at 9876543210; access_token=secret-token",
      stack: "Bearer secret-stack-token",
      category: "general",
      url: "https://citiviser.test/guest?access_token=private-value#fragment",
    })));

    expect(response.status).toBe(200);
    const stored = mocks.createErrorLog.mock.calls[0][0];
    expect(stored.message).toContain("[REDACTED_EMAIL]");
    expect(stored.message).toContain("[REDACTED_PHONE]");
    expect(stored.message).toContain("[REDACTED]");
    expect(stored.message).not.toContain("person@example.test");
    expect(stored.message).not.toContain("9876543210");
    expect(stored.stack).toContain("Bearer [REDACTED]");
    expect(stored.url).toBe("/guest");
    expect(stored.ip).toMatch(/^hmac:[a-f0-9]{32}$/);
  });

  it("does not reuse database credentials as an IP pseudonymisation key", async () => {
    vi.stubEnv("ERROR_LOG_IP_HMAC_SECRET", "");
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "");
    vi.stubEnv("DATABASE_URL", "postgres://sensitive-connection-string");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sensitive-service-role-key");

    const response = await POST(request(JSON.stringify({ message: "safe diagnostic" })));

    expect(response.status).toBe(200);
    expect(mocks.createErrorLog.mock.calls[0][0].ip).toBeNull();
    expect(JSON.stringify(mocks.createErrorLog.mock.calls[0][0])).not.toContain("203.0.113.40");
  });

  it("keeps telemetry best-effort when the database write fails", async () => {
    mocks.createErrorLog.mockRejectedValue(new Error("database unavailable"));
    const response = await POST(request(JSON.stringify({ message: "test", category: "general" })));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: false });
  });
});
