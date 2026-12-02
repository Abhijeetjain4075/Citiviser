// lib/cronAuth.ts — Constant-time authorization for scheduled/cron routes
//
// Every cron-style route (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`)
// shares this check. Two properties matter:
//   1. Fail closed when CRON_SECRET is missing — an unconfigured deployment
//      must never be triggerable by an anonymous request.
//   2. Compare the presented token in constant time, so the response latency
//      does not reveal how many leading bytes of the secret were correct.

import { timingSafeEqual } from "crypto";

export type CronAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

export function checkCronAuth(request: Request): CronAuthResult {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured." };
  }

  const presented = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  const presentedBuf = Buffer.from(presented, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  // timingSafeEqual throws on length mismatch; the length itself is not a
  // secret (it is the fixed "Bearer " prefix plus the operator's secret).
  if (presentedBuf.length !== expectedBuf.length) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  if (!timingSafeEqual(presentedBuf, expectedBuf)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}
