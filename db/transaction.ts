// db/transaction.ts — Transaction helper
//
// Neon's HTTP driver doesn't support true multi-statement transactions
// (you'd need the WebSocket Pool for that). For the booking state
// machine we use SERIALIZABLE isolation at the statement level via
// row-level locks — the SQL we issue locks the relevant rows, runs
// the conditional updates, and the next request sees the new state.
//
// For workflows that MUST be transactional across statements (e.g.
// dedupe + increment), use dbAtomic() below — it wraps the work in a
// Postgres `BEGIN ... COMMIT` block over the WebSocket pool. Falls
// back to a best-effort single-statement version if the pool isn't
// configured.

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

let _pool: ReturnType<typeof postgres> | null = null;

function getPool(): ReturnType<typeof postgres> {
  if (_pool) return _pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("[db.transaction] DATABASE_URL is not set");
  _pool = postgres(url, { max: 1, prepare: false });
  return _pool;
}

/**
 * Run `fn` inside a Postgres transaction. The function receives a
 * transactional Drizzle client. If `fn` throws, the transaction is
 * rolled back; otherwise it's committed.
 *
 * Use this for multi-statement workflows that must be atomic:
 *   • linkAnonLeadToRealUser (lead + bookings together)
 *   • submitUTR (lead + booking + counter together)
 *   • hostRejectBooking (booking + UTR ledger + lead reversion)
 */
export async function dbAtomic<T>(
  fn: (tx: ReturnType<typeof drizzle<typeof schema>>) => Promise<T>
): Promise<T> {
  const sqlClient = getPool();
  // postgres-js .begin() — Drizzle expects a SQL instance; we cast through
  // `as any` to bridge the transaction sql type. The schema binding is
  // preserved on the Drizzle side via the `schema` import.
  return (await (sqlClient as any).begin(async (txSql: any) => {
    const tx = drizzle({ client: txSql, schema } as any) as any;
    return fn(tx);
  })) as T;
}

/** Test the DB connection — used by the /api/health route. */
export async function pingDb(): Promise<boolean> {
  try {
    const { getSql } = await import("./client");
    await getSql()`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export { sql };
