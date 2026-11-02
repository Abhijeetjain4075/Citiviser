import { describe, expect, it } from "vitest";
import { getBaseUrl } from "./site";

describe("getBaseUrl", () => {
  it("prefers the configured canonical base URL", () => {
    expect(getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_BASE_URL: "https://www.example.test/",
      NEXT_PUBLIC_SITE_URL: "https://fallback.example.test",
    })).toBe("https://www.example.test");
  });

  it("accepts the Vercel production hostname when no explicit URL is configured", () => {
    expect(getBaseUrl({
      NODE_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "citiviser.vercel.app",
    })).toBe("https://citiviser.vercel.app");
  });

  it("uses localhost outside production when no URL is configured", () => {
    expect(getBaseUrl({ NODE_ENV: "development" })).toBe("http://localhost:3000");
  });

  it("retains the historic canonical production fallback during environment migration", () => {
    expect(getBaseUrl({ NODE_ENV: "production" })).toBe("https://citiviser.vercel.app");
  });

  it("rejects insecure production origins", () => {
    expect(() => getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "http://example.test",
    })).toThrow(/HTTPS in production/);
  });

  it.each([
    "javascript:alert(1)",
    "https://user:password@example.test",
    "https://example.test/path",
    "https://example.test/?next=attacker",
    "https://example.test/#fragment",
    "not a valid url",
  ])("rejects unsafe canonical URL %s", (value) => {
    expect(() => getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: value,
    })).toThrow();
  });
});
