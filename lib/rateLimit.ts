// lib/rateLimit.ts — Re-export shim
//
// The canonical implementation is now in db/repo/rateLimit.ts (Postgres).
// This file is preserved so that any code that imports
//   import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
// continues to work after the Firestore → Postgres migration.
export { checkRateLimit, getClientIP } from "@/db/repo/rateLimit";
export type { RateLimitOptions, RateLimitResult } from "@/db/repo/rateLimit";
