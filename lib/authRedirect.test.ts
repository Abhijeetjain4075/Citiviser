import { describe, expect, it } from "vitest";
import {
  CANONICAL_PRODUCTION_ORIGIN,
  buildAuthCallbackUrl,
  isGeneratedDeploymentHost,
  resolveAuthOrigin,
  safeNextPath,
} from "./authRedirect";

const DEPLOYMENT_HOST = "citiviser-abhijeet-jains-projects-6ef9200f.vercel.app";
const PREVIEW_HOST = "citiviser-abc123-abhijeet-jains-projects-6ef9200f.vercel.app";

describe("isGeneratedDeploymentHost", () => {
  it("flags deployment and preview hosts", () => {
    expect(isGeneratedDeploymentHost(DEPLOYMENT_HOST)).toBe(true);
    expect(isGeneratedDeploymentHost(PREVIEW_HOST)).toBe(true);
    expect(isGeneratedDeploymentHost(DEPLOYMENT_HOST.toUpperCase())).toBe(true);
  });

  it("does not flag the project production domain or custom domains", () => {
    expect(isGeneratedDeploymentHost("citiviser.vercel.app")).toBe(false);
    expect(isGeneratedDeploymentHost("www.citiviser.com")).toBe(false);
    expect(isGeneratedDeploymentHost("localhost")).toBe(false);
  });
});

describe("resolveAuthOrigin", () => {
  it("keeps the canonical production origin", () => {
    expect(resolveAuthOrigin(CANONICAL_PRODUCTION_ORIGIN)).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("https://citiviser.vercel.app/")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("citiviser.vercel.app")).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("allows a generated HTTPS deployment host only when preview opt-in is explicit", () => {
    expect(resolveAuthOrigin(`https://${PREVIEW_HOST}`)).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin(`https://${PREVIEW_HOST}`, true)).toBe(`https://${PREVIEW_HOST}`);
    expect(resolveAuthOrigin("http://attacker.example", true)).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("https://user:pass@example.test", true)).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("falls back to the canonical origin when nothing is configured", () => {
    expect(resolveAuthOrigin(undefined)).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("   ")).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("rejects a generated deployment host as the production origin", () => {
    expect(resolveAuthOrigin(`https://${DEPLOYMENT_HOST}`)).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin(`https://${PREVIEW_HOST}`)).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("keeps loopback HTTP for local development", () => {
    expect(resolveAuthOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(resolveAuthOrigin("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
  });

  it("rejects insecure remote origins", () => {
    expect(resolveAuthOrigin("http://citiviser.vercel.app")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("http://evil.example")).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });

  it("rejects origins carrying credentials, paths, queries or non-HTTP schemes", () => {
    expect(resolveAuthOrigin("https://user:pass@citiviser.vercel.app")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("https://citiviser.vercel.app/path")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("https://citiviser.vercel.app/?next=evil")).toBe(CANONICAL_PRODUCTION_ORIGIN);
    expect(resolveAuthOrigin("javascript:alert(1)")).toBe(CANONICAL_PRODUCTION_ORIGIN);
  });
});

describe("safeNextPath", () => {
  it("keeps internal paths and their query strings", () => {
    expect(safeNextPath("/guest")).toBe("/guest");
    expect(safeNextPath("/host/bookings?tab=open")).toBe("/host/bookings?tab=open");
  });

  it("falls back to the root for anything that could leave the site", () => {
    for (const value of [
      null,
      undefined,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "/ok\nSet-Cookie: x",
      "guest",
    ]) {
      expect(safeNextPath(value)).toBe("/");
    }
  });
});

describe("buildAuthCallbackUrl", () => {
  it("builds the canonical callback for production", () => {
    expect(buildAuthCallbackUrl(CANONICAL_PRODUCTION_ORIGIN, "/guest")).toBe(
      `${CANONICAL_PRODUCTION_ORIGIN}/auth/callback?next=%2Fguest`,
    );
  });

  it("omits an empty or unsafe next instead of forwarding it", () => {
    expect(buildAuthCallbackUrl(CANONICAL_PRODUCTION_ORIGIN)).toBe(
      `${CANONICAL_PRODUCTION_ORIGIN}/auth/callback`,
    );
    expect(buildAuthCallbackUrl(CANONICAL_PRODUCTION_ORIGIN, "/")).toBe(
      `${CANONICAL_PRODUCTION_ORIGIN}/auth/callback`,
    );
    expect(buildAuthCallbackUrl(CANONICAL_PRODUCTION_ORIGIN, "https://evil.example")).toBe(
      `${CANONICAL_PRODUCTION_ORIGIN}/auth/callback`,
    );
  });

  it("keeps the local development origin without a redirect loop", () => {
    const url = new URL(buildAuthCallbackUrl("http://localhost:3000", "/host"));
    expect(url.origin).toBe("http://localhost:3000");
    expect(url.pathname).toBe("/auth/callback");
    expect(url.searchParams.get("next")).toBe("/host");
  });

  it("never points at a deployment host when the configured origin is one", () => {
    const origin = resolveAuthOrigin(`https://${DEPLOYMENT_HOST}`);
    const url = new URL(buildAuthCallbackUrl(origin, "/guest"));
    expect(url.hostname).toBe("citiviser.vercel.app");
  });
});
