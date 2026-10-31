// db/repo/rateLimit.ts — Distributed rate limit on Postgres
//
// Canonical distributed limiter for all server routes; lib/rateLimit.ts is a compatibility re-export.
// Postgres `ON CONFLICT ... DO UPDATE` is a single round-trip
// upsert that atomically increments the counter — perfect for
// rate limiting. The `reset_at` window is computed at the DB level.

import { createHmac } from "node:crypto";
import { sql } from "drizzle-orm";
import { getSql } from "../client";

export interface RateLimitOptions {
  key:      string;
  max:      number;
  windowMs: number;
  /** When true, deny on DB failure (for AI-cost routes). Default fail-open for UX routes. */
  failClosed?: boolean;
}

export interface RateLimitResult {
  allowed:   boolean;
  remaining: number;
  resetAt:   number;
  /** True when the backing store failed and failClosed denied the request. */
  backendUnavailable?: boolean;
}

/**
 * Atomic upsert + increment. Returns the new (count, resetAt) state
 * and the caller decides if `count > max` => denied.
 *
 * One round-trip, fully race-safe, no hot loop in JS. Beats the
 * Firestore read-modify-write pattern in both latency and cost.
 */
export async function checkRateLimit(opts: RateLimitOptions): Promise<RateLimitResult> {
  if (typeof opts.key !== "string" || opts.key.length < 1 || opts.key.length > 1_024) {
    throw new RangeError("Rate-limit key must contain between 1 and 1,024 characters.");
  }
  if (!Number.isSafeInteger(opts.max) || opts.max < 1 || opts.max > 1_000_000) {
    throw new RangeError("Rate-limit maximum must be a positive safe integer.");
  }
  if (!Number.isSafeInteger(opts.windowMs) || opts.windowMs < 1_000 || opts.windowMs > 7 * 24 * 60 * 60 * 1_000) {
    throw new RangeError("Rate-limit window must be between 1 second and 7 days.");
  }

  const now = Date.now();
  const resetAt = now + opts.windowMs;
  // Store a keyed digest rather than raw IPs, UIDs, email-derived scopes or
  // lossy character substitutions. The digest also prevents punctuation and
  // truncation collisions between distinct logical callers.
  const rawScope = opts.key.split(":", 1)[0] || "unknown";
  const scope = rawScope.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32) || "unknown";
  // This key is a separate cryptographic secret, not a database credential.
  // Never derive stable caller pseudonyms from DATABASE_URL or a service-role key.
  const hmacSecret = process.env.RATE_LIMIT_HMAC_SECRET;
  if (!hmacSecret) {
    console.warn("[rateLimit] dedicated HMAC key missing for scope=" + scope + ";", {
      errorName: "ConfigurationError",
      policy: opts.failClosed ? "fail-closed" : "fail-open",
    });
    if (opts.failClosed) {
      return { allowed: false, remaining: 0, resetAt: now + opts.windowMs, backendUnavailable: true };
    }
    return { allowed: true, remaining: opts.max, resetAt: now + opts.windowMs };
  }

  const digest = createHmac("sha256", hmacSecret).update(opts.key).digest("hex");
  const safeKey = `${scope}:${digest}`;

  // Best-effort bounded cleanup: expired counters are not security evidence.
  // Cleanup must never break the primary limiter decision, including if getSql()
  // throws synchronously before it can return a promise.
  if (Math.random() < 0.01) {
    try {
      void getSql()`
        WITH expired AS (
          SELECT ctid
            FROM rate_limits
           WHERE reset_at < now() - interval '24 hours'
           ORDER BY reset_at
           LIMIT 500
        )
        DELETE FROM rate_limits
         WHERE ctid IN (SELECT ctid FROM expired)
      `.catch((error) => {
        console.warn("[rateLimit] bounded cleanup failed:", error instanceof Error ? error.name : "unknown");
      });
    } catch (error) {
      console.warn("[rateLimit] bounded cleanup could not start:", error instanceof Error ? error.name : "unknown");
    }
  }

  try {
    const result = await getSql()`
      INSERT INTO rate_limits (key, count, reset_at, updated_at)
      VALUES (${safeKey}, 1, to_timestamp(${resetAt} / 1000.0), now())
      ON CONFLICT (key) DO UPDATE
        SET count = CASE
              WHEN rate_limits.reset_at < now() THEN 1
              ELSE rate_limits.count + 1
            END,
            reset_at = CASE
              WHEN rate_limits.reset_at < now() THEN to_timestamp(${resetAt} / 1000.0)
              ELSE rate_limits.reset_at
            END,
            updated_at = now()
      RETURNING count, extract(epoch from reset_at) * 1000 AS reset_ms
    ` as Array<{ count: number; reset_ms: number }>;

    const row     = result[0];
    const count   = Number(row?.count ?? 0);
    const rowReset = Number(row?.reset_ms ?? resetAt);
    return {
      allowed:   count <= opts.max,
      remaining: Math.max(0, opts.max - count),
      resetAt:   rowReset,
    };
  } catch (err) {
    // Driver errors can contain SQL text, bound values and connection details.
    // Keep telemetry to the endpoint scope, error class and a bounded SQLSTATE.
    const scope = opts.key.split(":")[0] || "unknown";
    const candidate = err as { code?: unknown; cause?: { code?: unknown } };
    const rawCode = candidate?.code ?? candidate?.cause?.code;
    const code = typeof rawCode === "string" && /^[0-9A-Z_]{1,16}$/.test(rawCode)
      ? rawCode
      : undefined;
    console.warn(
      "[rateLimit] Postgres unavailable for scope=" + scope + ", " +
      (opts.failClosed ? "failing closed" : "failing open") + ":",
      {
        errorName: err instanceof Error ? err.name : "UnknownError",
        ...(code ? { code } : {}),
      },
    );
    if (opts.failClosed) {
      return { allowed: false, remaining: 0, resetAt: now + opts.windowMs, backendUnavailable: true };
    }
    return { allowed: true, remaining: opts.max, resetAt: now + opts.windowMs };
  }
}

export function getClientIP(req: Request): string {
  // Prefer Vercel's verified forwarding header; fall back to standard headers.
  // x-forwarded-for remains spoofable behind untrusted proxies — combined with
  // per-account limits in actions for defense in depth.
  return (
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}
