import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { checkCronAuth } from "./cronAuth";

const ORIGINAL_SECRET = process.env.CRON_SECRET;

function req(authorization?: string): Request {
  return new Request("https://citiviser.test/api/cron/retention", {
    headers: authorization ? { authorization } : {},
  });
}

beforeEach(() => {
  process.env.CRON_SECRET = "test-cron-secret-value";
});

afterEach(() => {
  if (ORIGINAL_SECRET === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = ORIGINAL_SECRET;
});

describe("checkCronAuth", () => {
  it("accepts the exact bearer token", () => {
    expect(checkCronAuth(req("Bearer test-cron-secret-value"))).toEqual({ ok: true });
  });

  it("rejects a missing Authorization header", () => {
    const result = checkCronAuth(req());
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("rejects a wrong token of the same length", () => {
    const result = checkCronAuth(req("Bearer test-cron-secret-XXXXX"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("rejects a token with a different length", () => {
    const result = checkCronAuth(req("Bearer short"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(401);
  });

  it("fails closed when CRON_SECRET is unset", () => {
    delete process.env.CRON_SECRET;
    const result = checkCronAuth(req("Bearer anything"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(503);
  });
});
