import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
  verifyAndEnrichScrapedVenue: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("@/lib/groq", () => ({
  verifyAndEnrichScrapedVenue: mocks.verifyAndEnrichScrapedVenue,
}));
vi.mock("@/db/client", () => ({ getDb: mocks.getDb }));

import { GET } from "./route";

describe("GET /api/scraper/fuel-pump", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    vi.stubGlobal("fetch", mocks.fetch);
  });

  it("requires the cron bearer token", async () => {
    const response = await GET(new Request("https://citiviser.test/api/scraper/fuel-pump"));

    expect(response.status).toBe(401);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.verifyAndEnrichScrapedVenue).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("returns a paused response without contacting providers, invoking AI or writing prospects", async () => {
    const response = await GET(new Request("https://citiviser.test/api/scraper/fuel-pump", {
      headers: { authorization: "Bearer test-cron-secret" },
    }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toMatchObject({
      status: "paused",
      code: "DISCOVERY_PROVIDER_NOT_APPROVED",
    });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.verifyAndEnrichScrapedVenue).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });

  it("fails closed when CRON_SECRET is missing", async () => {
    vi.stubEnv("CRON_SECRET", "");

    const response = await GET(new Request("https://citiviser.test/api/scraper/fuel-pump", {
      headers: { authorization: "Bearer " },
    }));

    expect(response.status).toBe(503);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});
