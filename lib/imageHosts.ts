// lib/imageHosts.ts — the ONE image-host allowlist.
//
// The same policy previously existed as four drifting copies
// (lib/cover.ts, app/api/host/listings, app/actions/venue.ts and
// app/api/analyze-image — which additionally hard-coded a single deployment
// hostname, so every analysis request 422'd on a custom domain or preview
// host). Keeping them in sync by hand is how a write path ends up persisting a
// URL the renderer rejects. This module owns the list; callers only ask.
//
// Keep this list aligned with next.config.mjs `images.remotePatterns`.

import { getBaseUrl } from "./site";

/** Third-party hosts allowed to serve venue/blog imagery. */
export const IMAGE_HOSTS = [
  "firebasestorage.googleapis.com", // legacy rows, retained until re-hosted
  "storage.googleapis.com",
  "lh3.googleusercontent.com",
  "lh4.googleusercontent.com",
  "lh5.googleusercontent.com",
  "lh6.googleusercontent.com",
  "res.cloudinary.com",
  "images.unsplash.com",
  "www.gstatic.com",
  "gen.pollinations.ai",
] as const;

function hostMatches(hostname: string, domain: string): boolean {
  const h = hostname.toLowerCase();
  return h === domain || h.endsWith(`.${domain}`);
}

export interface ImageHostOptions {
  /** Also accept the deployment's own canonical hostname (getBaseUrl()). */
  includeSiteHost?: boolean;
}

/** True when `hostname` is an approved image host (exact or subdomain). */
export function isAllowedImageHost(hostname: string, opts: ImageHostOptions = {}): boolean {
  if (!hostname) return false;
  if (IMAGE_HOSTS.some((domain) => hostMatches(hostname, domain))) return true;
  if (opts.includeSiteHost) {
    try {
      const siteHost = new URL(getBaseUrl()).hostname;
      if (hostMatches(hostname, siteHost)) return true;
    } catch {
      // Unconfigured/invalid canonical origin: no site-host match.
    }
  }
  return false;
}

/**
 * Validate an absolute https image URL on an approved host.
 * Rejects credentials, fragments and non-443 ports (header-smuggling and
 * origin-confusion vectors on an otherwise-trusted hostname).
 */
export function isAllowedImageUrl(value: unknown, opts: ImageHostOptions = {}): value is string {
  if (typeof value !== "string" || !value) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  if (url.username !== "" || url.password !== "" || url.hash !== "") return false;
  if (url.port !== "" && url.port !== "443") return false;
  return isAllowedImageHost(url.hostname, opts);
}
