import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

function request(authorization?: string): Request {
  return new Request("https://citiviser.test/api/scraper/fuel-pump", {
    method: "GET",
    headers: authorization ? { authorization } : undefined,
  });
}

describe("GET /api/scraper/fuel-pump", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("fails closed when the cron secret is missing", async () => {
    vi.stubEnv("CRON_SECRET", "");

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store, max-age=0");
    await expect(response.json()).resolves.toMatchObject({
      code: "CRON_SECRET_NOT_CONFIGURED",
    });
  });

  it("rejects requests with an invalid bearer token", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret");

    const response = await GET(request("Bearer wrong"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      error: "Unauthorized",
    });
  });

  it("does not execute the legacy scraper for an authorized request", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret");

    const response = await GET(request("Bearer test-cron-secret"));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      status: "paused",
      code: "DISCOVERY_DISABLED",
    });
  });
});
