import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getSql } = vi.hoisted(() => ({ getSql: vi.fn() }));
vi.mock("../client", () => ({ getSql }));

import { checkRateLimit } from "./rateLimit";

describe("Postgres rate-limit outage behavior", () => {
  beforeEach(() => {
    getSql.mockReset();
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "test-rate-limit-hmac-secret");
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    getSql.mockReturnValue((..._args: unknown[]) => Promise.reject(new Error("database unavailable")));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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


describe("rate-limit key privacy and validation", () => {
  beforeEach(() => {
    getSql.mockReset();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "test-hmac-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("stores stable keyed digests rather than raw IP addresses", async () => {
    const sqlCall = vi.fn().mockResolvedValue([
      { count: 1, reset_ms: Date.now() + 60_000 },
    ]);
    getSql.mockReturnValue(sqlCall);

    await checkRateLimit({
      key: "public-venues:list:203.0.113.20",
      max: 60,
      windowMs: 60_000,
      failClosed: true,
    });

    const storedKey = sqlCall.mock.calls[0][1] as string;
    expect(storedKey).toMatch(/^public-venues:[a-f0-9]{64}$/);
    expect(storedKey).not.toContain("203.0.113.20");
    expect(sqlCall.mock.calls[0].slice(1)).not.toContain("203.0.113.20");
  });

  it("does not collapse distinct punctuation variants into the same rate-limit counter", async () => {
    const sqlCall = vi.fn().mockResolvedValue([
      { count: 1, reset_ms: Date.now() + 60_000 },
    ]);
    getSql.mockReturnValue(sqlCall);

    await checkRateLimit({ key: "public-search:user/a", max: 20, windowMs: 60_000 });
    await checkRateLimit({ key: "public-search:user_a", max: 20, windowMs: 60_000 });

    const firstKey = sqlCall.mock.calls[0][1] as string;
    const secondKey = sqlCall.mock.calls[1][1] as string;
    expect(firstKey).not.toBe(secondKey);
  });

  it("fails closed instead of falling back to database credentials when the dedicated key is missing", async () => {
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "");
    vi.stubEnv("DATABASE_URL", "postgres://must-not-be-used");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "must-not-be-used");
    const logSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await checkRateLimit({
      key: "payments:caller-123",
      max: 5,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result).toMatchObject({ allowed: false, remaining: 0, backendUnavailable: true });
    expect(getSql).not.toHaveBeenCalled();
    expect(logSpy.mock.calls.flat().join(" ")).not.toContain("must-not-be-used");
  });

  it("keeps fail-open routes available without deriving a digest from database credentials", async () => {
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "");
    vi.stubEnv("DATABASE_URL", "postgres://must-not-be-used");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "must-not-be-used");
    const result = await checkRateLimit({
      key: "health:caller-123",
      max: 5,
      windowMs: 60_000,
    });

    expect(result.allowed).toBe(true);
    expect(getSql).not.toHaveBeenCalled();
  });

  it("continues the primary rate-limit decision when bounded cleanup rejects", async () => {
    const cleanupSql = vi.fn().mockRejectedValue(new Error("cleanup unavailable"));
    const primarySql = vi.fn().mockResolvedValue([
      { count: 1, reset_ms: Date.now() + 60_000 },
    ]);
    getSql.mockReturnValueOnce(cleanupSql).mockReturnValueOnce(primarySql);
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await checkRateLimit({
      key: "public-search:203.0.113.80",
      max: 10,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result.allowed).toBe(true);
    expect(cleanupSql).toHaveBeenCalledTimes(1);
    expect(String(cleanupSql.mock.calls[0][0])).toContain("LIMIT 500");
    expect(primarySql).toHaveBeenCalledTimes(1);
  });

  it("continues the primary rate-limit decision when cleanup cannot initialize", async () => {
    const primarySql = vi.fn().mockResolvedValue([
      { count: 1, reset_ms: Date.now() + 60_000 },
    ]);
    getSql.mockImplementationOnce(() => {
      throw new Error("connection not configured");
    }).mockReturnValueOnce(primarySql);
    vi.spyOn(Math, "random").mockReturnValue(0);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const result = await checkRateLimit({
      key: "public-search:203.0.113.81",
      max: 10,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result.allowed).toBe(true);
    expect(primarySql).toHaveBeenCalledTimes(1);
  });

  it("rejects invalid limits instead of silently creating a weak counter", async () => {
    await expect(checkRateLimit({
      key: "test:key",
      max: 0,
      windowMs: 60_000,
    })).rejects.toThrow("maximum must be a positive safe integer");
    await expect(checkRateLimit({
      key: "test:key",
      max: 5,
      windowMs: 0,
    })).rejects.toThrow("window must be between 1 second and 7 days");
    await expect(checkRateLimit({
      key: "x".repeat(1_025),
      max: 5,
      windowMs: 60_000,
    })).rejects.toThrow("key must contain between 1 and 1,024 characters");
    expect(getSql).not.toHaveBeenCalled();
  });
});
