// Log retention purges (PII minimization).
// error_logs: 30 days. audit_log: 365 days (subject to legal retention policy).
import { getSql } from "@/db/client";

export interface RetentionPurgeResult {
  errorsRemoved: number;
  auditsRemoved: number;
  failures: Array<{ table: "error_logs" | "audit_log"; message: string }>;
}

export async function purgeExpiredLogs(): Promise<RetentionPurgeResult> {
  const sql = getSql();
  const result: RetentionPurgeResult = {
    errorsRemoved: 0,
    auditsRemoved: 0,
    failures: [],
  };

  try {
    const rows = await sql`
      DELETE FROM error_logs
      WHERE created_at < now() - interval '30 days'
      RETURNING id
    `;
    result.errorsRemoved = rows.length;
  } catch (error) {
    console.error("[retention] error_logs purge failed:", error);
    result.failures.push({
      table: "error_logs",
      message: error instanceof Error ? error.message : "Unknown database error",
    });
  }

  try {
    const rows = await sql`
      DELETE FROM audit_log
      WHERE created_at < now() - interval '365 days'
      RETURNING id
    `;
    result.auditsRemoved = rows.length;
  } catch (error) {
    console.error("[retention] audit_log purge failed:", error);
    result.failures.push({
      table: "audit_log",
      message: error instanceof Error ? error.message : "Unknown database error",
    });
  }

  return result;
}
