import axios from "axios";
import { lookup } from "node:dns/promises";
import https from "node:https";
import net from "node:net";
import * as ipaddr from "ipaddr.js";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);
const BLOCKED_LOCAL_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".test",
  ".invalid",
  ".example",
  ".onion",
];
const DEFAULT_TIMEOUT_MS = 6_000;
const DNS_TIMEOUT_MS = 3_000;
const MAX_REDIRECTS = 2;
const DEFAULT_MAX_CONTENT_BYTES = 512 * 1024;

export interface SafeUrlResult {
  ok: boolean;
  url?: string;
  reason?: string;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxContentBytes?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
}

export interface SafeFetchResult {
  data: string;
  url: string;
  status: number;
}

function normalizedHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
}

/** True only for globally routable unicast addresses. */
export function isPublicIpAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  try {
    const parsed = ipaddr.parse(address);
    if (parsed.kind() === "ipv6") {
      const ipv6 = parsed as ipaddr.IPv6;
      if (ipv6.isIPv4MappedAddress()) {
        return ipv6.toIPv4Address().range() === "unicast";
      }
    }
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

/**
 * Validate and normalize an externally supplied website URL. HTTP is upgraded
 * to HTTPS; all other protocols, credentials, local hostnames, and non-public
 * IP literals are rejected before any network lookup/request occurs.
 */
export function safeScrapeUrl(raw: string | null | undefined): SafeUrlResult {
  if (!raw || typeof raw !== "string" || raw.trim() === "") {
    return { ok: false, reason: "empty" };
  }

  let candidate = raw.trim();
  if (!/^https?:\/\//i.test(candidate)) candidate = `https://${candidate}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, reason: "malformed" };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: "protocol" };
  }
  if (parsed.username || parsed.password) return { ok: false, reason: "userinfo" };

  const host = normalizedHost(parsed.hostname);
  if (!host) return { ok: false, reason: "empty-host" };
  if (BLOCKED_HOSTNAMES.has(host)) return { ok: false, reason: "blocked-host" };
  if (BLOCKED_LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, reason: "internal-host" };
  }

  const family = net.isIP(host);
  if (family && !isPublicIpAddress(host)) {
    return { ok: false, reason: "non-public-ip" };
  }

  // Prefer an encrypted request even if a source listed an HTTP URL.
  if (parsed.protocol === "http:") parsed.protocol = "https:";
  return { ok: true, url: parsed.toString() };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function resolvePublicAddresses(hostname: string): Promise<Array<{ address: string; family: 4 | 6 }>> {
  const host = normalizedHost(hostname);
  const family = net.isIP(host);
  if (family) {
    if (!isPublicIpAddress(host)) throw new Error("Refusing non-public IP address.");
    return [{ address: host, family: family as 4 | 6 }];
  }

  const records = await withTimeout(
    lookup(host, { all: true, verbatim: true }),
    DNS_TIMEOUT_MS,
    "DNS lookup timed out.",
  );
  if (records.length === 0 || records.some((record) => !isPublicIpAddress(record.address))) {
    throw new Error("Refusing host that resolves to a non-public IP address.");
  }
  return records.map((record) => ({ address: record.address, family: record.family as 4 | 6 }));
}

function makePinnedAgent(hostname: string, addresses: Array<{ address: string; family: 4 | 6 }>): https.Agent {
  const expectedHost = normalizedHost(hostname);
  type PinnedLookupOptions = { all?: boolean; family?: number };
  type LookupCallback = (...args: unknown[]) => void;

  const pinnedLookup = ((
    requestedHost: string,
    options: PinnedLookupOptions | LookupCallback,
    callback?: LookupCallback,
  ) => {
    // Node supports both lookup(host, callback) and lookup(host, options, callback).
    const cb = (typeof options === "function" ? options : callback) as LookupCallback;
    const opts: PinnedLookupOptions = typeof options === "function" ? {} : options;

    if (normalizedHost(requestedHost) !== expectedHost) {
      cb(new Error("Unexpected hostname requested from pinned HTTPS agent."));
      return;
    }

    const family = Number(opts.family || 0);
    const candidates = family ? addresses.filter((record) => record.family === family) : addresses;
    if (candidates.length === 0) {
      cb(new Error("No pinned address for requested address family."));
      return;
    }
    if (opts.all) cb(null, candidates);
    else cb(null, candidates[0].address, candidates[0].family);
  }) as unknown as import("node:net").LookupFunction;

  return new https.Agent({ keepAlive: false, lookup: pinnedLookup });
}

/**
 * Fetch HTML from a semi-trusted URL without allowing DNS rebinding or unsafe
 * redirects. Every hop is independently validated and DNS-pinned; redirects
 * are never followed by Axios automatically.
 */
export async function safeFetchHtml(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const timeoutMs = Math.max(500, Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 15_000));
  const maxBytes = Math.max(1, Math.min(options.maxContentBytes ?? DEFAULT_MAX_CONTENT_BYTES, 2 * 1024 * 1024));
  const redirectLimit = Math.max(0, Math.min(options.maxRedirects ?? MAX_REDIRECTS, MAX_REDIRECTS));
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= redirectLimit; hop++) {
    const safe = safeScrapeUrl(currentUrl);
    if (!safe.ok || !safe.url) throw new Error(`Unsafe scrape URL (${safe.reason ?? "invalid"}).`);

    const url = new URL(safe.url);
    // This lookup and the HTTPS agent are paired so the socket connects only
    // to the addresses whose public ranges were checked above.
    const addresses = await resolvePublicAddresses(url.hostname);
    const agent = makePinnedAgent(url.hostname, addresses);

    try {
      const response = await axios.get<string>(safe.url, {
        timeout: timeoutMs,
        maxContentLength: maxBytes,
        maxBodyLength: maxBytes,
        maxRedirects: 0,
        responseType: "text",
        validateStatus: () => true,
        proxy: false,
        httpsAgent: agent,
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
          ...options.headers,
        },
      });

      const location = response.headers.location;
      if (response.status >= 300 && response.status < 400 && location) {
        if (hop >= redirectLimit) throw new Error("Too many redirects.");
        currentUrl = new URL(location, safe.url).toString();
        continue;
      }
      if (response.status < 200 || response.status >= 300) {
        throw new Error(`Website returned HTTP ${response.status}.`);
      }
      if (typeof response.data !== "string") throw new Error("Website response was not text.");
      return { data: response.data, url: safe.url, status: response.status };
    } finally {
      agent.destroy();
    }
  }

  throw new Error("Too many redirects.");
}
