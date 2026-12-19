// lib/site.ts — validated canonical origin for metadata, OAuth and redirects.
// The configured origin is trusted deployment configuration, never a request Host header.

import { CANONICAL_PRODUCTION_ORIGIN, isGeneratedDeploymentHost } from "./authRedirect";

type SiteEnvironment = {
  NEXT_PUBLIC_BASE_URL?: string;
  NEXT_PUBLIC_SITE_URL?: string;
  NEXT_PUBLIC_APP_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  NODE_ENV?: string;
  VERCEL_ENV?: string;
};

function canonicalOrigin(): string {
  return new URL(CANONICAL_PRODUCTION_ORIGIN).origin;
}

function normalizeOrigin(value: string, label: string, production: boolean): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error("[site] " + label + " is empty.");

  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : "https://" + trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("[site] " + label + " must be a valid absolute URL or hostname.");
  }

  if (!["https:", "http:"].includes(parsed.protocol)) {
    throw new Error("[site] " + label + " must use HTTPS (HTTP is allowed only for local development).");
  }
  const loopbackHost = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(
    parsed.hostname.toLowerCase(),
  );
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && !production && loopbackHost)) {
    throw new Error("[site] " + label + " must use HTTPS (HTTP is allowed only for local development).");
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    throw new Error("[site] " + label + " must not contain credentials and must include a hostname.");
  }
  if (parsed.search || parsed.hash || (parsed.pathname !== "" && parsed.pathname !== "/")) {
    throw new Error("[site] " + label + " must be an origin only; query strings, fragments and paths are not allowed.");
  }
  // A generated deployment hostname can sit behind Vercel authentication, so
  // it must never become the production sign-in or metadata origin. Keep the
  // site up and use the canonical domain instead of failing every request.
  if (production && isGeneratedDeploymentHost(parsed.hostname)) {
    console.error(
      "[site] " + label + " is a generated Vercel deployment hostname; using the canonical production domain instead.",
    );
    return canonicalOrigin();
  }

  return parsed.origin;
}

export function getBaseUrl(env: SiteEnvironment = process.env): string {
  // Next.js sets NODE_ENV=production for both production and Preview builds.
  // Use Vercel's deployment environment to distinguish them so a branch-scoped
  // Preview origin can receive its own PKCE/OAuth callback without weakening
  // the canonical Production-origin guard.
  const production = env.VERCEL_ENV
    ? env.VERCEL_ENV === "production"
    : env.NODE_ENV === "production";
  const configured =
    env.NEXT_PUBLIC_BASE_URL?.trim() ||
    env.NEXT_PUBLIC_SITE_URL?.trim() ||
    env.NEXT_PUBLIC_APP_URL?.trim();

  if (configured) return normalizeOrigin(configured, "canonical site URL", production);

  // Vercel supplies this system environment variable to deployed functions.
  if (env.VERCEL_PROJECT_PRODUCTION_URL?.trim()) {
    return normalizeOrigin(
      env.VERCEL_PROJECT_PRODUCTION_URL,
      "VERCEL_PROJECT_PRODUCTION_URL",
      production,
    );
  }

  // Preserve the historic production domain as a safe migration fallback.
  // Local development must never redirect to a production domain by default.
  return production ? canonicalOrigin() : "http://localhost:3000";
}
