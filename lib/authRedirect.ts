// lib/authRedirect.ts — one shared policy for authentication redirect URLs.
//
// Safe in both the browser bundle and the server runtime: no Node or Next
// imports, no request headers. Both sides must agree on where sign-in ends, so
// the canonical origin, the deployment-host rejection and the "next" policy
// live here once instead of in three copies.

/** The only customer-facing origin for production authentication. */
export const CANONICAL_PRODUCTION_ORIGIN = "https://citiviser.vercel.app";

const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
const CANONICAL_HOSTNAME = new URL(CANONICAL_PRODUCTION_ORIGIN).hostname;

/**
 * True for a generated Vercel hostname such as
 * `citiviser-abhijeet-jains-projects-6ef9200f.vercel.app` or a preview host.
 *
 * The project's only public vercel.app domain is the canonical host. Any
 * other `*.vercel.app` name is a per-deployment or preview host, which can
 * require Vercel authentication and must never be a sign-in destination.
 * Custom domains are not affected by this check.
 */
export function isGeneratedDeploymentHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host.endsWith(".vercel.app")) return false;
  return host !== CANONICAL_HOSTNAME;
}

/**
 * Accept only an internal application path. Absolute URLs, protocol-relative
 * URLs, backslash tricks and control characters fall back to the site root, so
 * a crafted `next` can never move the browser to another origin.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/")) return "/";
  if (value.startsWith("//")) return "/";
  if (value.includes("\\")) return "/";
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return "/";
  return value;
}

/**
 * Resolve the browser-side origin for sign-in. The result is always an origin,
 * never a deployment host:
 *   • a valid configured origin is kept;
 *   • loopback HTTP is kept for local development only;
 *   • a generated deployment host, an insecure non-loopback origin, or an
 *     unparsable value falls back to the canonical production origin.
 */
export function resolveAuthOrigin(
  raw?: string | null,
  allowGeneratedPreviewHost = false,
): string {
  const value = (raw ?? "").trim();
  if (!value) return CANONICAL_PRODUCTION_ORIGIN;

  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return CANONICAL_PRODUCTION_ORIGIN;
  }

  if (parsed.username || parsed.password) return CANONICAL_PRODUCTION_ORIGIN;
  if (parsed.search || parsed.hash) return CANONICAL_PRODUCTION_ORIGIN;
  if (parsed.pathname !== "" && parsed.pathname !== "/") return CANONICAL_PRODUCTION_ORIGIN;

  const hostname = parsed.hostname.toLowerCase();
  if (parsed.protocol === "http:") {
    return LOOPBACK_HOSTNAMES.has(hostname) ? parsed.origin : CANONICAL_PRODUCTION_ORIGIN;
  }
  if (parsed.protocol !== "https:") return CANONICAL_PRODUCTION_ORIGIN;
  if (isGeneratedDeploymentHost(hostname) && !allowGeneratedPreviewHost) {
    return CANONICAL_PRODUCTION_ORIGIN;
  }
  return parsed.origin;
}

/**
 * Build the OAuth / magic-link callback URL. The same path is used for every
 * email flow (confirmation, magic link, recovery), because Supabase sends the
 * user back with a PKCE `code` that only `/auth/callback` can exchange.
 */
export function buildAuthCallbackUrl(origin: string, next?: string | null): string {
  const url = new URL("/auth/callback", origin);
  const target = safeNextPath(next);
  if (target !== "/") url.searchParams.set("next", target);
  return url.toString();
}
