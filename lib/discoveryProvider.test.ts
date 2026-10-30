import { describe, expect, it, vi } from "vitest";
import {
  discoverVenuesDynamically,
  DiscoveryProviderNotConfiguredError,
} from "@/automation/discoverVenues";

describe("licensed venue discovery boundary", () => {
  it("fails closed when no approved commercial provider adapter is configured", async () => {
    await expect(discoverVenuesDynamically("Delhi", "Banquet Hall"))
      .rejects.toBeInstanceOf(DiscoveryProviderNotConfiguredError);
  });

  it("does not make unsolicited network requests while discovery is disabled", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      await expect(discoverVenuesDynamically("Delhi", "Hotel"))
        .rejects.toMatchObject({ code: "DISCOVERY_PROVIDER_NOT_CONFIGURED" });
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
