import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { isAllowedImageHost, isAllowedImageUrl } from "./imageHosts";

describe("isAllowedImageHost", () => {
  it("accepts an exact approved host", () => {
    expect(isAllowedImageHost("res.cloudinary.com")).toBe(true);
  });

  it("accepts a subdomain of an approved host", () => {
    expect(isAllowedImageHost("bucket.storage.googleapis.com")).toBe(true);
  });

  it("rejects an unapproved host", () => {
    expect(isAllowedImageHost("evil.example.com")).toBe(false);
  });

  it("rejects look-alike suffixes", () => {
    expect(isAllowedImageHost("res.cloudinary.com.evil.example")).toBe(false);
  });

  describe("site host opt-in", () => {
    const original = process.env.NEXT_PUBLIC_SITE_URL;

    beforeEach(() => {
      process.env.NEXT_PUBLIC_SITE_URL = "https://venues.example.org";
    });

    afterEach(() => {
      if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = original;
    });

    it("is NOT accepted unless includeSiteHost is requested", () => {
      expect(isAllowedImageHost("venues.example.org")).toBe(false);
    });

    it("is accepted when includeSiteHost is requested (replaces the hard-coded vercel.app literal)", () => {
      expect(isAllowedImageHost("venues.example.org", { includeSiteHost: true })).toBe(true);
    });
  });
});

describe("isAllowedImageUrl", () => {
  it("accepts a plain https URL on an approved host", () => {
    expect(isAllowedImageUrl("https://res.cloudinary.com/demo/image/upload/a.jpg")).toBe(true);
  });

  it("rejects http", () => {
    expect(isAllowedImageUrl("http://res.cloudinary.com/demo/a.jpg")).toBe(false);
  });

  it("rejects credentials in the authority", () => {
    expect(isAllowedImageUrl("https://user:pass@res.cloudinary.com/a.jpg")).toBe(false);
  });

  it("rejects a non-443 port", () => {
    expect(isAllowedImageUrl("https://res.cloudinary.com:8443/a.jpg")).toBe(false);
  });

  it("rejects a fragment", () => {
    expect(isAllowedImageUrl("https://res.cloudinary.com/a.jpg#x")).toBe(false);
  });

  it("rejects non-string and malformed values", () => {
    expect(isAllowedImageUrl(null)).toBe(false);
    expect(isAllowedImageUrl("not a url")).toBe(false);
    expect(isAllowedImageUrl(42)).toBe(false);
  });
});
