// db/transaction.ts — Transaction helper
//
// postgres-js drives a real Postgres `BEGIN … COMMIT` block. The connection is
// checked out from the process-wide pool (db/pool.ts) for the duration of
// `fn`, so concurrent transactions run on separate pooled connections instead
// of serialising behind a dedicated single-connection client.
//
// Use this for multi-statement workflows that must be atomic:
//   • linkAnonLeadToRealUser (lead + bookings together)
//   • submitUTR (lead + booking + UTR ledger together)
//   • hostRejectBooking (booking + UTR ledger + lead reversion)
//   • claim review (venue ownership + moderation/audit rows)
//
// Row-level locking policy lives in the callers: lock the parent venue first,
// then dependent rows, so cross-workflow deadlocks cannot form.

import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import type { Sql } from "postgres";
import { getSql } from "./pool";

/**
 * Run `fn` inside a Postgres transaction. The function receives a
 * transactional Drizzle client. If `fn` throws, the transaction is rolled
 * back; otherwise it is committed. The original error is rethrown unchanged,
 * so callers can map `ActionError` messages to the client.
 */
export async function dbAtomic<T>(
  fn: (tx: ReturnType<typeof drizzle<typeof schema>>) => Promise<T>
): Promise<T> {
  const sqlClient = getSql();
  // postgres-js .begin() checks out one pooled connection for the callback;
  // Drizzle wraps that connection with the same schema binding as getDb().
  // The generic is preserved through the returned value.
  return (await sqlClient.begin(async (txSql) => {
    const tx = drizzle(txSql as unknown as Sql, { schema }) as unknown as Parameters<typeof fn>[0];
    return fn(tx);
  })) as T;
}

/** Test the DB connection — used by the /api/health route. */
export async function pingDb(): Promise<boolean> {
  try {
    await getSql()`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export { sql };
