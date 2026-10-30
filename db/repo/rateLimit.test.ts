import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSql } = vi.hoisted(() => ({ getSql: vi.fn() }));
vi.mock("../client", () => ({ getSql }));

import { checkRateLimit } from "./rateLimit";

describe("Postgres rate-limit outage behavior", () => {
  beforeEach(() => {
    getSql.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    getSql.mockReturnValue((..._args: unknown[]) => Promise.reject(new Error("database unavailable")));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("marks a fail-closed denial as a backend outage, not a user rate-limit hit", async () => {
    const logSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await checkRateLimit({
      key: "contact:127.0.0.1",
      max: 5,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.backendUnavailable).toBe(true);
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain("127.0.0.1");
  });

  it("keeps fail-open UX routes available while marking no false outage denial", async () => {
    const result = await checkRateLimit({
      key: "public-search:127.0.0.1",
      max: 20,
      windowMs: 60_000,
    });

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(20);
    expect(result.backendUnavailable).toBeUndefined();
  });
});
