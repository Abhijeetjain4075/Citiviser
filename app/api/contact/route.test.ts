import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  getClientIP: vi.fn(),
}));

vi.mock("@/lib/rateLimit", () => ({
  checkRateLimit: mocks.checkRateLimit,
  getClientIP: mocks.getClientIP,
}));

import { POST } from "./route";

const fetchMock = vi.fn();

function request(body: unknown, rawBody?: string) {
  return new NextRequest("https://citiviser.test/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: rawBody ?? JSON.stringify(body),
  });
}

function validPayload() {
  return {
    name: "Example Guest",
    email: "guest@example.test",
    subject: "Question",
    message: "Please tell me how the booking process works.",
  };
}

describe("POST /api/contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_EMAIL", "inbox@example.test");
    vi.stubEnv("RESEND_API_KEY", "test-only-resend-key");
    vi.stubEnv("EMAIL_FROM", "Citiviser <contact@example.test>");
    vi.stubGlobal("fetch", fetchMock);
    mocks.getClientIP.mockReturnValue("203.0.113.17");
    mocks.checkRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 4,
      resetAt: Date.now() + 60_000,
      backendUnavailable: false,
    });
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "email-test-id" }), { status: 200 }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("fails closed with 503 when the distributed rate-limit store is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      backendUnavailable: true,
    });

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 429 when the IP quota is exhausted", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      backendUnavailable: false,
    });

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses a bounded, hashed rate-limit key without sending email on failure", async () => {
    await POST(request(validPayload()));

    expect(mocks.checkRateLimit).toHaveBeenCalledWith(expect.objectContaining({
      key: "contact:ip:203.0.113.17",
      max: 5,
      windowMs: 15 * 60 * 1000,
      failClosed: true,
    }));
  });

  it("rejects oversized bodies before calling the email provider", async () => {
    const response = await POST(request({}, JSON.stringify({
      ...validPayload(),
      message: "x".repeat(17_000),
    })));

    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects invalid fields, excessive lengths and unknown properties", async () => {
    const invalidEmail = await POST(request({ ...validPayload(), email: "not-an-email" }));
    expect(invalidEmail.status).toBe(400);

    const tooLong = await POST(request({ ...validPayload(), name: "n".repeat(101) }));
    expect(tooLong.status).toBe(400);

    const unknownField = await POST(request({ ...validPayload(), admin: true }));
    expect(unknownField.status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires an explicit sender identity instead of using a provider onboarding fallback", async () => {
    vi.stubEnv("EMAIL_FROM", "");

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("escapes user-controlled HTML and never puts the source IP into the email", async () => {
    const payload = {
      ...validPayload(),
      name: '<img src=x onerror="alert(1)">',
      message: "<script>alert('x')</script>",
    };

    const response = await POST(request(payload));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sent = JSON.parse(String(options.body));
    expect(sent.from).toBe("Citiviser <contact@example.test>");
    expect(sent.reply_to).toBe(payload.email);
    expect(sent.html).toContain("&lt;img");
    expect(sent.html).toContain("&lt;script&gt;");
    expect(sent.html).not.toContain("<img");
    expect(sent.html).not.toContain("203.0.113.17");
  });

  it("returns a sanitized provider error without leaking response content", async () => {
    fetchMock.mockResolvedValue(new Response("private provider account details", { status: 500 }));

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: "Your message could not be delivered. Please try again later.",
    });
  });

  it("returns a retryable service error when the provider request fails", async () => {
    fetchMock.mockRejectedValue(new Error("private provider URL and token detail"));

    const response = await POST(request(validPayload()));

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
    expect(await response.json()).toEqual({
      error: "Our contact service is temporarily unavailable. Please try again later.",
    });
  });
});
