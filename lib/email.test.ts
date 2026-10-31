import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/site", () => ({
  getBaseUrl: () => "https://citiviser.vercel.app",
}));

const bookingEmail = {
  to: "guest@example.test",
  guestName: "A Guest",
  venueName: "A Venue",
  eventDate: "2026-11-10",
  timeSlot: "18:00",
  totalAmount: 25_000,
  bookingId: "booking_123456789",
};

async function loadEmailModule(apiKey: string, sender: string) {
  vi.resetModules();
  vi.stubEnv("RESEND_API_KEY", apiKey);
  vi.stubEnv("EMAIL_FROM", sender);
  return import("./email");
}

describe("transactional email delivery", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("reports missing provider configuration instead of silently pretending to send", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.mocked(fetch);
    const email = await loadEmailModule("", "");

    await email.emailBookingConfirmed(bookingEmail);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("[email] transactional delivery skipped", {
      reason: "missing_api_key",
    });
  });

  it("requires a configured sender and rejects newline-bearing sender headers", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.mocked(fetch);

    const noSender = await loadEmailModule("re_test_secret", "");
    await noSender.emailBookingConfirmed(bookingEmail);

    const invalidSender = await loadEmailModule("re_test_secret", "Citiviser\\r\\nBcc: victim@example.test");
    await invalidSender.emailBookingConfirmed(bookingEmail);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenNthCalledWith(1, "[email] transactional delivery skipped", {
      reason: "missing_sender",
    });
    expect(warn).toHaveBeenNthCalledWith(2, "[email] transactional delivery skipped", {
      reason: "invalid_sender",
    });
  });

  it("sends with a bounded, CR/LF-free subject and a finite request timeout", async () => {
    const fetchMock = vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const email = await loadEmailModule(
      "re_test_secret",
      "Citiviser <notifications@example.test>",
    );
    const venueName = "Venue\\r\\nBcc: victim@example.test";

    await email.emailBookingConfirmed({ ...bookingEmail, venueName });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init?.method).toBe("POST");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer re_test_secret",
      "Content-Type": "application/json",
    });
    const payload = JSON.parse(String(init?.body));
    expect(payload.from).toBe("Citiviser <notifications@example.test>");
    expect(payload.to).toBe(bookingEmail.to);
    expect(payload.subject).not.toMatch(/[\\r\\n]/);
    expect(payload.subject.length).toBeLessThanOrEqual(240);
    expect(payload.html).toContain("Venue&amp;#x27;");
  });

  it("logs provider rejection status without logging the recipient or response body", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ message: "Recipient guest@example.test was rejected" }), {
        status: 429,
        headers: { "content-type": "application/json" },
      }),
    );
    const email = await loadEmailModule(
      "re_test_secret",
      "Citiviser <notifications@example.test>",
    );

    await email.emailBookingConfirmed(bookingEmail);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith("[email] transactional provider rejected delivery", {
      status: 429,
    });
    expect(JSON.stringify(error.mock.calls)).not.toContain(bookingEmail.to);
  });

  it("logs network failures without throwing into the booking transaction", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fetch).mockRejectedValue(new TypeError("network unavailable"));
    const email = await loadEmailModule(
      "re_test_secret",
      "Citiviser <notifications@example.test>",
    );

    await expect(email.emailBookingConfirmed(bookingEmail)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith("[email] transactional provider request failed", {
      errorName: "TypeError",
      timedOut: false,
    });
  });
});
