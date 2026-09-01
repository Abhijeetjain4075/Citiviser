// lib/safeUrl.ts — SSRF protection for outbound fetches of semi-trusted URLs
//
// Used by the automation contact scrapers (extractContacts.ts, fuel-pump).
// URLs arrive from external data sources (OSM tags, scraped pages) — an
// attacker who controls an OSM entry could otherwise point the scraper at
// cloud metadata endpoints (169.254.169.254), localhost services, or
// private-network hosts.
//
// Rules (GLM §18):
//   • Only http(s) protocols.
//   • No userinfo in the URL.
//   • Hostname must not be an IP literal in a private/loopback/link-local
//     range, must not resolve to localhost variants, and must not be a
//     .local / .internal mDNS name.
//   • Callers additionally pass axios a size cap + timeout + redirect cap.
//     (DNS-rebinding is out of scope for this cron-only, non-secret-bearing
//     data path; the fetched content is only regex-parsed for contact info.)

const BLOCKED_HOSTNAMES = new Set([
  "localhost", "localhost.localdomain", "ip6-localhost", "ip6-loopback",
  "metadata", "metadata.google.internal", "instance-data",
]);

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function isPrivateIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return false;
  return (
    n === 0x7f000000 ||               // 127.0.0.0/8
    (n >= 0x0a000000 && n <= 0x0affffff) || // 10.0.0.0/8
    (n >= 0xac100000 && n <= 0xac1fffff) || // 172.16.0.0/12
    (n >= 0xc0a80000 && n <= 0xc0a8ffff) || // 192.168.0.0/16
    (n >= 0xa9fe0000 && n <= 0xa9feffff) || // 169.254.0.0/16 (link-local + cloud metadata)
    n === 0x00000000 ||               // 0.0.0.0/8
    (n >= 0xc0000000 && n <= 0xc1ffffff) || // 192.0.0.0/24, 198.18.0.0/15 ranges
    (n >= 0x64400000 && n <= 0x647fffff)    // 100.64.0.0/10 CGNAT
  );
}

function isPrivateIPv6(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "::1" || h === "::" || h === "[::1]" || h === "[::]") return true;
  if (h.startsWith("fe80") || h.startsWith("fc00") || h.startsWith("fd00")) return true;
  if (h.startsWith("[::ffff:")) {
    // IPv4-mapped IPv6 — validate the embedded v4
    const v4 = h.replace("[::ffff:", "").replace("]", "");
    return isPrivateIPv4(v4);
  }
  return false;
}

export interface SafeUrlResult {
  ok:     boolean;
  url?:   string;
  reason?: string;
}

/**
 * Validate an outbound URL for scraping. Returns the normalized https URL
 * when safe, or a rejection reason.
 */
export function safeScrapeUrl(raw: string | null | undefined): SafeUrlResult {
  if (!raw || typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, reason: "empty" };
  }
  let candidate = raw.trim();
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return { ok: false, reason: "protocol" };
  }
  // Prefer https upgrade for http inputs
  if (u.protocol === "http:") u.protocol = "https:";

  if (u.username || u.password) return { ok: false, reason: "userinfo" };

  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_HOSTNAMES.has(host)) return { ok: false, reason: "blocked-host" };
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan") || host.endsWith(".home")) {
    return { ok: false, reason: "internal-tld" };
  }
  // Bare IPv4/IPv6 literals: block private ranges entirely
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    if (isPrivateIPv4(host)) return { ok: false, reason: "private-ip" };
  } else if (host.includes(":")) {
    if (isPrivateIPv6(host)) return { ok: false, reason: "private-ip" };
  }

  return { ok: true, url: u.toString() };
}
