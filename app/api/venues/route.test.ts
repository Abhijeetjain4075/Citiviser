import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/repo/venues", () => ({
  listPublicVenues: vi.fn(),
}));
vi.mock("@/lib/utils", () => ({
  VENUE_CATEGORIES: ["Banquet Hall", "Other"],
}));

import { NextRequest } from "next/server";
import { listPublicVenues } from "@/db/repo/venues";
import { GET } from "./route";

describe("public venues API", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the canonical verified, guest-safe repository query", async () => {
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET(new NextRequest(
      "https://citiviser.test/api/venues?city=Jaipur&category=Banquet%20Hall&limit=25",
    ));

    expect(response.status).toBe(200);
    expect(listPublicVenues).toHaveBeenCalledWith({
      city: "Jaipur",
      propertyType: "Banquet Hall",
      limit: 25,
    });
    await expect(response.json()).resolves.toEqual({ venues: [] });
  });

  it("ignores unsupported categories and relies on the repository's hard limit", async () => {
    vi.mocked(listPublicVenues).mockResolvedValue([] as never);

    const response = await GET(new NextRequest(
      "https://citiviser.test/api/venues?category=not-a-category&limit=999",
    ));

    expect(response.status).toBe(200);
    expect(listPublicVenues).toHaveBeenCalledWith({
      city: undefined,
      propertyType: undefined,
      limit: 50,
    });
  });
});
