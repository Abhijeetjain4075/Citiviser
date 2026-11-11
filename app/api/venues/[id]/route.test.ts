import { beforeEach, describe, expect, it, vi } from "vitest";

const { getDbMock, selectMock, fromMock, whereMock, limitMock } = vi.hoisted(() => ({
  getDbMock: vi.fn(),
  selectMock: vi.fn(),
  fromMock: vi.fn(),
  whereMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("@/db/client", () => ({
  getDb: getDbMock,
}));

import { NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { GET } from "./route";

const publicVenue = {
  id: "venue-123",
  slug: "venue-123",
  propertyName: "Verified venue",
  propertyType: "Banquet Hall",
  listingType: "Venue",
  city: "Jaipur",
  state: "Rajasthan",
  price: "25000",
  minGuestCapacity: 100,
  maxGuestCapacity: 500,
  coverImage: null,
  images: [],
  amenities: [],
  description: "Public venue description",
  status: "published",
};

function request(id: string) {
  return GET(
    new NextRequest(`https://citiviser.test/api/venues/${id}`),
    { params: Promise.resolve({ id }) },
  );
}

describe("GET /api/venues/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limitMock.mockResolvedValue([publicVenue]);
    whereMock.mockReturnValue({ limit: limitMock });
    fromMock.mockReturnValue({ where: whereMock });
    selectMock.mockReturnValue({ from: fromMock });
    vi.mocked(getDb).mockReturnValue({ select: selectMock } as never);
  });

  it("selects and returns only the explicit guest-safe field projection", async () => {
    const response = await request("venue-123");
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ venue: publicVenue });

    const projection = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(projection).sort()).toEqual([
      "city",
      "coverImage",
      "description",
      "id",
      "images",
      "listingType",
      "maxGuestCapacity",
      "minGuestCapacity",
      "price",
      "propertyName",
      "propertyType",
      "slug",
      "state",
      "status",
      "amenities",
    ].sort());

    for (const privateField of [
      "ownerUid",
      "ownerName",
      "ownerEmail",
      "ownerPhone",
      "hostUpiId",
      "verifiedByAdminId",
      "moderationNotes",
    ]) {
      expect(projection).not.toHaveProperty(privateField);
    }
    expect(whereMock).toHaveBeenCalledOnce();
  });

  it("returns 404 when the row fails the public listing predicate", async () => {
    limitMock.mockResolvedValue([]);

    const response = await request("unverified-venue");

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "Venue not found" });
  });

  it("rejects invalid or overlong venue IDs before querying", async () => {
    const response = await request("x".repeat(121));

    expect(response.status).toBe(400);
    expect(getDbMock).not.toHaveBeenCalled();
  });
});
