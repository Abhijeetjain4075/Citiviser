import { describe, expect, it } from "vitest";
import { getPublicIndexableUrls } from "@/lib/indexableUrls";

describe("public indexable URL allowlist", () => {
  it("returns only explicitly public routes on the configured origin", () => {
    const urls = getPublicIndexableUrls("https://citiviser.vercel.app");
    expect(urls).toContain("https://citiviser.vercel.app/venues");
    expect(urls).toContain("https://citiviser.vercel.app/help-center");
    expect(urls).toContain("https://citiviser.vercel.app/announcements");
    expect(urls).not.toContain("https://citiviser.vercel.app/host/listings");
    expect(urls.some((url) => url.includes("/admin"))).toBe(false);
    expect(urls.some((url) => url.includes("/guest"))).toBe(false);
  });

  it("rejects origins containing credentials, query or hash", () => {
    expect(() => getPublicIndexableUrls("https://user:secret@citiviser.example")).toThrow();
    expect(() => getPublicIndexableUrls("https://citiviser.example?preview=1")).toThrow();
    expect(() => getPublicIndexableUrls("https://citiviser.example/#admin")).toThrow();
  });

  it("rejects non-http protocols", () => {
    expect(() => getPublicIndexableUrls("javascript:alert(1)")).toThrow();
    expect(() => getPublicIndexableUrls("file:///etc/passwd")).toThrow();
  });
});
