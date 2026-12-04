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

import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import { getSql } from "./pool";

/**
 * Run `fn` inside a Postgres transaction. The function receives a
 * transactional Drizzle client. If `fn` throws, the transaction is rolled
 * back; otherwise it is committed. The original error is rethrown unchanged,
 * so callers can map `ActionError` messages to the client.
 */
export async function dbAtomic<T>(
  fn: (tx: PostgresJsDatabase<typeof schema>) => Promise<T>
): Promise<T> {
  // Drizzle's own transaction entry point, never a hand-rolled wrapper around
  // postgres-js' callback. `sql.begin()` hands the callback a `TransactionSql`
  // that has no `.options`, and drizzle-orm's postgres-js driver reads
  // `client.options.parsers` when constructing a database over it — the old
  // `drizzle(txSql)` call therefore threw `TypeError: Cannot read properties
  // of undefined (reading 'parsers')` on the first statement of every atomic
  // workflow (lead, booking, quote, claim review). db.transaction() reuses the
  // pooled connection and the already-configured dialect/session instead.
  const db = drizzle(getSql(), { schema });
  return db.transaction((tx) => fn(tx as PostgresJsDatabase<typeof schema>));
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
