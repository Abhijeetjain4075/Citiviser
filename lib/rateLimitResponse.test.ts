import { describe, expect, it } from "vitest";
import { rateLimitFailureResponse } from "./rateLimitResponse";

describe("rateLimitFailureResponse", () => {
  it("returns null when every bucket is available and under quota", () => {
    expect(rateLimitFailureResponse([
      { allowed: true, remaining: 3, resetAt: Date.now() + 60_000, backendUnavailable: false },
      { allowed: true, remaining: 8, resetAt: Date.now() + 60_000, backendUnavailable: false },
    ], { limited: "Limit reached", unavailable: "Protection unavailable" })).toBeNull();
  });

  it("returns 429 only when an available bucket actually denies the request", async () => {
    const response = rateLimitFailureResponse([
      { allowed: true, remaining: 2, resetAt: Date.now() + 60_000, backendUnavailable: false },
      { allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false },
    ], { limited: "Limit reached", unavailable: "Protection unavailable" });

    expect(response?.status).toBe(429);
    expect(await response?.json()).toEqual({ error: "Limit reached" });
    expect(Number(response?.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(response?.headers.get("cache-control")).toContain("no-store");
  });

  it("returns 503 when the limiter store is unavailable, even if another bucket denies", async () => {
    const response = rateLimitFailureResponse([
      { allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: false },
      { allowed: false, remaining: 0, resetAt: Date.now() + 60_000, backendUnavailable: true },
    ], { limited: "Limit reached", unavailable: "Protection unavailable" });

    expect(response?.status).toBe(503);
    expect(await response?.json()).toEqual({ error: "Protection unavailable" });
    expect(response?.headers.get("retry-after")).toBe("30");
  });

  it("detects fail-open backend outages instead of treating them as successful quota checks", async () => {
    const response = rateLimitFailureResponse([
      { allowed: true, remaining: 20, resetAt: Date.now() + 60_000, backendUnavailable: true },
    ], { limited: "Limit reached", unavailable: "Protection unavailable" });

    expect(response?.status).toBe(503);
  });
});
