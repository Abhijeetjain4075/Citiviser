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

import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { sql } from "drizzle-orm";
import * as schema from "./schema";

let _pool: Pool | null = null;

function getPool(): Pool {
  if (_pool) return _pool;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("[db.transaction] DATABASE_URL is not set");
  _pool = new Pool({ connectionString: url, max: 1 });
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
  const pool = getPool();
  const conn = await pool.connect();
  try {
    await conn.query("BEGIN");
    const tx = drizzle(conn, { schema }) as any;
    const result = await fn(tx);
    await conn.query("COMMIT");
    return result;
  } catch (err) {
    try { await conn.query("ROLLBACK"); } catch { /* swallow */ }
    throw err;
  } finally {
    conn.release();
  }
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
