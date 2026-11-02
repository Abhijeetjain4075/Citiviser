// db/repo/rateLimit.ts — Distributed rate limit on Postgres
//
// Canonical distributed limiter for all server routes; lib/rateLimit.ts is a compatibility re-export.
// Postgres `ON CONFLICT ... DO UPDATE` is a single round-trip
// upsert that atomically increments the counter — perfect for
// rate limiting. The `reset_at` window is computed at the DB level.

import { createHash } from "node:crypto";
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
  /** True when the rate-limit store failed and the result is a fail-closed or fail-open fallback. */
  backendUnavailable?: boolean;
}

/**
 * Atomic upsert + increment. Returns the new (count, resetAt) state
 * and the caller decides if `count > max` => denied.
 *
 * One round-trip, fully race-safe, no hot loop in JS. Beats the
 * Firestore read-modify-write pattern in both latency and cost.
 */
function logCleanupFailure(error: unknown): void {
  console.warn("[rateLimit] cleanup failed.", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
}

export async function checkRateLimit(opts: RateLimitOptions): Promise<RateLimitResult> {
  const now      = Date.now();
  const resetAt  = now + opts.windowMs;
  // poka-yoke: never persist user IDs or IP addresses in the rate-limit key.
  // A versioned digest also avoids collisions from lossy punctuation replacement.
  const keyHash = createHash("sha256").update(opts.key).digest("hex");
  const safeKey = `rl:v2:${keyHash}`;

  // Self-healing storage: rate_limits rows are otherwise immortal and grow
  // unboundedly on a free-tier DB. Purge expired rows on ~1% of calls
  // (probabilistic, so no request pays a consistent cleanup tax) with a
  // hard 24h grace after expiry so in-flight windows stay observable.
  if (Math.random() < 0.01) {
    // Cleanup is best-effort and must never bypass the primary limiter's
    // configured fail-open/fail-closed result. getSql() can throw
    // synchronously during client initialization, before a Promise exists.
    try {
      void getSql()`DELETE FROM rate_limits WHERE reset_at < now() - interval '24 hours'`
        .catch(logCleanupFailure);
    } catch (error) {
      logCleanupFailure(error);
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

    const row = result[0];
    // poka-yoke: a missing/malformed RETURNING row is a storage failure, not
    // a new zero-count window. This preserves fail-closed behavior.
    if (!row) throw new Error("rate_limit_returning_row_missing");
    const count = Number(row.count);
    const rowReset = Number(row.reset_ms);
    if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(rowReset) || rowReset <= now) {
      throw new Error("rate_limit_returning_row_invalid");
    }
    return {
      allowed:   count <= opts.max,
      remaining: Math.max(0, opts.max - count),
      resetAt:   rowReset,
      backendUnavailable: false,
    };
  } catch (err) {
    // Fail-open for UX routes, fail-closed for AI-cost routes to prevent
    // cost blowout during DB outages.
    const candidate = err as { code?: unknown; cause?: { code?: unknown } };
    const rawCode = candidate?.code ?? candidate?.cause?.code;
    const code = typeof rawCode === "string" && /^[0-9A-Z_]{1,16}$/.test(rawCode)
      ? rawCode
      : undefined;
    // Do not log the original key or driver error: keys may identify a user/IP
    // and driver messages can contain SQL parameters or connection details.
    console.warn("[rateLimit] Postgres unavailable.", {
      keyHash: keyHash.slice(0, 12),
      failureMode: opts.failClosed ? "closed" : "open",
      errorName: err instanceof Error ? err.name : "UnknownError",
      ...(code ? { code } : {}),
    });
    if (opts.failClosed) {
      return { allowed: false, remaining: 0, resetAt: now + opts.windowMs, backendUnavailable: true };
    }
    return { allowed: true, remaining: opts.max, resetAt: now + opts.windowMs, backendUnavailable: true };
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
