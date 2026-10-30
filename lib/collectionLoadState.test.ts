import { describe, expect, it } from "vitest";
import { getCollectionLoadState } from "@/lib/collectionLoadState";

describe("getCollectionLoadState", () => {
  it("prioritizes a failed request over an empty fallback array", () => {
    expect(getCollectionLoadState(true, 0)).toBe("unavailable");
  });

  it("distinguishes a successful empty collection from a failed request", () => {
    expect(getCollectionLoadState(false, 0)).toBe("empty");
  });

  it("marks a successful non-empty collection as ready", () => {
    expect(getCollectionLoadState(false, 3)).toBe("ready");
  });
});
