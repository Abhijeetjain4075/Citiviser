import { describe, expect, it } from "vitest";
import { normalizeGuestCapacity } from "@/lib/venueCapacity";

describe("normalizeGuestCapacity", () => {
  it.each([undefined, null, 0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1.5, "", "unknown"])(
    "keeps invalid or missing maximum capacity unknown (%s)",
    (maxGuestCapacity) => {
      expect(normalizeGuestCapacity({ maxGuestCapacity }).maxGuestCapacity).toBeNull();
    },
  );

  it("preserves valid positive integer capacity bounds", () => {
    expect(normalizeGuestCapacity({ minGuestCapacity: 25, maxGuestCapacity: 250 })).toEqual({
      minGuestCapacity: 25,
      maxGuestCapacity: 250,
    });
  });

  it("does not invent a maximum when the supplied bounds contradict each other", () => {
    expect(normalizeGuestCapacity({ minGuestCapacity: 120, maxGuestCapacity: 80 })).toEqual({
      minGuestCapacity: 120,
      maxGuestCapacity: null,
    });
  });

  it("rejects unsafe integer capacities", () => {
    expect(normalizeGuestCapacity({ maxGuestCapacity: Number.MAX_SAFE_INTEGER + 1 }).maxGuestCapacity).toBeNull();
  });
});
