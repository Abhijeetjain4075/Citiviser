// lib/retention.ts — log retention purges (PII minimization).
// error_logs: 30 days. audit_log: 365 days (SOC2 accounting) — adjust per counsel.
import { getSql } from "@/db/client";

export async function purgeExpiredLogs(): Promise<{ errors: number; audits: number }> {
  const sql = getSql();
  let errors = 0;
  let audits = 0;
  try {
    const e = await sql`DELETE FROM error_logs WHERE created_at < now() - interval '30 days'`;
    errors = (e as any)?.count ?? 0;
  } catch (err) {
    console.warn("[retention] error_logs purge failed:", err);
  }
  try {
    const a = await sql`DELETE FROM audit_log WHERE created_at < now() - interval '365 days'`;
    audits = (a as any)?.count ?? 0;
  } catch (err) {
    console.warn("[retention] audit_log purge failed:", err);
  }
  return { errors, audits };
}
