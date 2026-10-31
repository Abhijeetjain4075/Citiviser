import { beforeEach, describe, expect, it, vi } from "vitest";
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

function request(body: string, headers: Record<string, string> = {
  "content-type": "application/json",
}) {
  return new NextRequest("https://citiviser.test/api/contact", {
    method: "POST",
    headers,
    body,
  });
}

const validBody = {
  name: "Test User",
  email: "sender@example.test",
  subject: "Venue enquiry",
  message: "Please share details about venue availability.",
};

describe("POST /api/contact", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.stubEnv("RESEND_API_KEY", "test-resend-key");
    vi.stubEnv("ADMIN_EMAIL", "ops@example.test");
    vi.stubEnv("EMAIL_FROM", "Citiviser <no-reply@example.test>");
    mocks.checkRateLimit.mockResolvedValue({ allowed: true, resetAt: Date.now() + 60_000 });
    mocks.getClientIP.mockReturnValue("203.0.113.70");
  });

  it("rejects non-JSON media types before consuming the body or calling the provider", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify(validBody), {
      "content-type": "text/plain",
    }));

    expect(response.status).toBe(415);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects extra client-controlled identity or routing fields", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify({
      ...validBody,
      uid: "victim-uid",
      to: "attacker@example.test",
      admin: true,
    })));

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("escapes HTML and strips CRLF from the email subject", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify({
      ...validBody,
      name: "Test\r\nBCC: attacker@example.test",
      subject: "Enquiry\r\nBcc: attacker@example.test",
      message: "<img src=x onerror=alert(1)>\nPlease reply.",
    })));
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);

    expect(response.status).toBe(200);
    expect(sent.to).toEqual(["ops@example.test"]);
    expect(sent.reply_to).toBe(validBody.email);
    expect(sent.subject).not.toMatch(/[\r\n]/);
    expect(sent.html).toContain("&lt;img");
    expect(sent.html).toContain("<br/>");
    expect(sent.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(sent.html).not.toContain("<img src=x");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("fails closed when the distributed rate limiter is unavailable", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      backendUnavailable: true,
      resetAt: Date.now() + 60_000,
    });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify(validBody)));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 429 when the sender has exceeded the IP quota", async () => {
    mocks.checkRateLimit.mockResolvedValue({
      allowed: false,
      resetAt: Date.now() + 60_000,
    });
    const response = await POST(request(JSON.stringify(validBody)));

    expect(response.status).toBe(429);
  });

  it("does not report success when provider delivery fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify(validBody)));

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: "Email delivery is temporarily unavailable." });
  });

  it("returns a gateway error on provider network failure", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network failure"));
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify(validBody)));

    expect(response.status).toBe(502);
  });

  it("returns 503 when the Resend account environment is not configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await POST(request(JSON.stringify(validBody)));

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
