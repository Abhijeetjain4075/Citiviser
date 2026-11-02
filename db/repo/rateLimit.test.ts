import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSql: vi.fn(),
}));

vi.mock("../client", () => ({ getSql: mocks.getSql }));

import { checkRateLimit } from "./rateLimit";

function makeTag(result: unknown) {
  return vi.fn().mockResolvedValue(result);
}

describe("checkRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores a versioned digest instead of the raw user or IP identifier", async () => {
    const tag = makeTag([{ count: 1, reset_ms: Date.now() + 60_000 }]);
    mocks.getSql.mockReturnValue(tag);

    const result = await checkRateLimit({
      key: "venue:claim-request:ip:203.0.113.10",
      max: 12,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result.allowed).toBe(true);
    const call = tag.mock.calls[0] as unknown[];
    const values = call.slice(1);
    expect(values[0]).toMatch(/^rl:v2:[a-f0-9]{64}$/);
    expect(JSON.stringify(values)).not.toContain("203.0.113.10");
  });

  it("does not let a best-effort cleanup initialization failure bypass the primary limiter", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const tag = makeTag([{ count: 1, reset_ms: Date.now() + 60_000 }]);
    mocks.getSql
      .mockImplementationOnce(() => {
        throw new Error("private cleanup connection details");
      })
      .mockReturnValue(tag);

    const result = await checkRateLimit({
      key: "enhance:account:host-123",
      max: 20,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result.allowed).toBe(true);
    expect(result.backendUnavailable).toBe(false);
    expect(mocks.getSql).toHaveBeenCalledTimes(2);
    const logs = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logs).not.toContain("private cleanup connection details");
  });

  it("returns the fail-closed fallback when primary client initialization throws synchronously", async () => {
    mocks.getSql.mockImplementation(() => {
      throw new Error("private primary connection details");
    });

    const result = await checkRateLimit({
      key: "enhance:account:host-123",
      max: 20,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result).toMatchObject({
      allowed: false,
      remaining: 0,
      backendUnavailable: true,
    });
    const logs = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logs).not.toContain("host-123");
    expect(logs).not.toContain("private primary connection details");
  });

  it("fails closed when the database returns no RETURNING row", async () => {
    mocks.getSql.mockReturnValue(makeTag([]));

    const result = await checkRateLimit({
      key: "venue:claim-request:user:host-123",
      max: 3,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result).toMatchObject({
      allowed: false,
      remaining: 0,
      backendUnavailable: true,
    });
  });

  it("fails closed when the database returns malformed counters", async () => {
    mocks.getSql.mockReturnValue(makeTag([{ count: null, reset_ms: Number.NaN }]));

    const result = await checkRateLimit({
      key: "venue:claim-request:user:host-123",
      max: 3,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result).toMatchObject({
      allowed: false,
      remaining: 0,
      backendUnavailable: true,
    });
  });

  it("preserves the documented fail-open fallback for non-critical UX routes", async () => {
    mocks.getSql.mockReturnValue(makeTag(Promise.reject(new Error("SQL includes user@example.test and secret details"))));

    const result = await checkRateLimit({
      key: "contact:203.0.113.10",
      max: 5,
      windowMs: 60_000,
      failClosed: false,
    });

    expect(result).toMatchObject({
      allowed: true,
      remaining: 5,
      backendUnavailable: true,
    });
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("user@example.test");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("203.0.113.10");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("secret details");
  });

  it("returns a controlled fail-closed result when the datastore throws", async () => {
    mocks.getSql.mockReturnValue(makeTag(Promise.reject(new Error("private connection details"))));

    const result = await checkRateLimit({
      key: "host-claim-search:user:host-123",
      max: 24,
      windowMs: 60_000,
      failClosed: true,
    });

    expect(result).toMatchObject({
      allowed: false,
      remaining: 0,
      backendUnavailable: true,
    });
    const log = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(log).not.toContain("host-123");
    expect(log).not.toContain("private connection details");
  });
});
