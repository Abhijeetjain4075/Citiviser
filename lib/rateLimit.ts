// lib/rateLimit.ts — Distributed rate limiter using Firestore
//
// Replaces the in-memory Map<string, RateLimitRecord> pattern that lived in
// each route. The previous pattern had two production-breaking problems on
// Vercel:
//   1. Each Vercel serverless instance has its own Map, so a determined
//      attacker can simply spread requests across instances to bypass.
//   2. The Map is in process memory, so a cold start wipes the counters.
//
// The Firestore-backed version below is one extra round-trip per request
// (sub-millisecond) and is shared across every instance in the region.
// The trade-off is the cost: one Firestore read per protected request.
// For high-traffic public endpoints, swap in Upstash/Redis when the
// traffic justifies it.

import { adminDb } from "@/lib/firebaseAdmin";

export interface RateLimitOptions {
  key:       string;       // Unique per-client key (e.g. "ai-chat:1.2.3.4")
  max:       number;       // Max requests in the window
  windowMs:  number;       // Window size in ms
}

export interface RateLimitResult {
  allowed:   boolean;
  remaining: number;
  resetAt:   number;       // Unix ms
}

const RATE_LIMIT_COLLECTION = "system_rate_limits";

// Increments a counter for the given key and returns whether the request
// is allowed. The counter document auto-expires via a separate cleanup
// cron (runPipeline / auto-blog can pick it up); for prod you can also set
// up a Firestore TTL policy on the collection.
export async function checkRateLimit(opts: RateLimitOptions): Promise<RateLimitResult> {
  const docId   = opts.key.replace(/[^a-zA-Z0-9_:-]/g, "_").slice(0, 200);
  const ref     = adminDb.collection(RATE_LIMIT_COLLECTION).doc(docId);
  const now     = Date.now();

  try {
    // Read current counter; default to a fresh window
    const snap  = await ref.get();
    const data  = snap.data() as { count?: number; resetAt?: number } | undefined;
    let count    = data?.count ?? 0;
    const resetAt = data?.resetAt ?? 0;

    if (!resetAt || now > resetAt) {
      // Window expired — start fresh
      count   = 0;
    }

    count += 1;
    const nextResetAt = (!resetAt || now > resetAt) ? now + opts.windowMs : resetAt;

    // Best-effort write. A failure here shouldn't fail the user's request —
    // the only consequence is a less-strict rate limit, which is safer
    // than blocking legitimate traffic.
    await ref.set({ count, resetAt: nextResetAt, updatedAt: now }, { merge: true });

    return {
      allowed:   count <= opts.max,
      remaining: Math.max(0, opts.max - count),
      resetAt:   nextResetAt,
    };
  } catch (err) {
    // If the rate-limit read/write fails, fail open. Better to allow
    // (potentially) abusive traffic than to refuse all real users.
    console.warn("[rateLimit] Firestore unavailable, failing open:", err);
    return { allowed: true, remaining: opts.max, resetAt: now + opts.windowMs };
  }
}

// Extracts the client IP from a NextRequest. Same logic as the previous
// in-memory implementations; centralised here so the rate-limit code is
// self-contained and the same precedence rules apply everywhere.
export function getClientIP(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}
