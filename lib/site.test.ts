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

  it("rejects remote HTTP origins in Vercel Preview and Production", () => {
    expect(() => getBaseUrl({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_BASE_URL: "http://citiviser-preview.example.com",
    })).toThrow(/HTTP is allowed only for local development/);

    expect(() => getBaseUrl({
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_BASE_URL: "http://citiviser.example.com",
    })).toThrow(/HTTP is allowed only for local development/);
  });

  it("accepts an explicitly configured generated HTTPS origin only in Vercel Preview", () => {
    expect(getBaseUrl({
      NODE_ENV: "production",
      VERCEL_ENV: "preview",
      NEXT_PUBLIC_BASE_URL: "https://citiviser-git-fix-mcp-e-0ac549-abhijeet-jains-projects-6ef9200f.vercel.app",
    })).toBe("https://citiviser-git-fix-mcp-e-0ac549-abhijeet-jains-projects-6ef9200f.vercel.app");

    expect(getBaseUrl({
      NODE_ENV: "production",
      VERCEL_ENV: "production",
      NEXT_PUBLIC_BASE_URL: "https://citiviser-git-fix-mcp-e-0ac549-abhijeet-jains-projects-6ef9200f.vercel.app",
    })).toBe("https://citiviser.vercel.app");
  });

  it("uses localhost outside production when no URL is configured", () => {
    expect(getBaseUrl({ NODE_ENV: "development" })).toBe("http://localhost:3000");
  });

  it("retains the historic canonical production fallback during environment migration", () => {
    expect(getBaseUrl({ NODE_ENV: "production" })).toBe("https://citiviser.vercel.app");
  });

  it("never uses a generated deployment hostname as the production origin", () => {
    expect(getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://citiviser-abhijeet-jains-projects-6ef9200f.vercel.app/",
    })).toBe("https://citiviser.vercel.app");

    expect(getBaseUrl({
      NODE_ENV: "production",
      VERCEL_PROJECT_PRODUCTION_URL: "citiviser-fd8t7jjyv-abhijeet-jains-projects-6ef9200f.vercel.app",
    })).toBe("https://citiviser.vercel.app");
  });

  it("keeps the canonical project domain and loopback development origins", () => {
    expect(getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_APP_URL: "https://citiviser.vercel.app",
    })).toBe("https://citiviser.vercel.app");
    expect(getBaseUrl({
      NODE_ENV: "development",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
    })).toBe("http://localhost:3000");
  });

  it("rejects insecure production origins", () => {
    expect(() => getBaseUrl({
      NODE_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "http://example.test",
    })).toThrow(/HTTPS.*local development/);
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
