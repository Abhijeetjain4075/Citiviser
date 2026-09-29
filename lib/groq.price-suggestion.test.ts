import { describe, expect, it } from "vitest";
import { suggestPrice } from "@/lib/groq";

describe("non-binding price suggestions", () => {
  it("returns a deterministic midpoint and never represents host acceptance", async () => {
    const result = await suggestPrice({ venueName: "Example Venue", basePrice: 50_000, userOffer: 40_000 });

    expect(result).toEqual({
      status: "suggestion",
      suggestedPrice: 45_000,
      message: expect.stringContaining("not a host quote or negotiation; no message or offer was sent"),
    });
  });

  it("rejects non-positive, non-finite, and unreasonably large inputs", async () => {
    await expect(suggestPrice({ venueName: "Example", basePrice: 0, userOffer: 100 })).rejects.toThrow("valid positive price");
    await expect(suggestPrice({ venueName: "Example", basePrice: Number.NaN, userOffer: 100 })).rejects.toThrow("valid positive price");
    await expect(suggestPrice({ venueName: "Example", basePrice: 100_000_001, userOffer: 100 })).rejects.toThrow("valid positive price");
  });
});
