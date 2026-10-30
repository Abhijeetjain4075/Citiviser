// Retention purges for short-lived diagnostic telemetry only.
//
// error_logs: 30 days. Audit, moderation, booking, UTR and financial records
// are deliberately preserved until the applicable legal, contractual and
// operational retention policy is formally approved and documented.
import { getSql } from "@/db/client";

export interface RetentionPurgeResult {
  errorsRemoved: number;
  /** Always zero: audit evidence is preserved pending an approved policy. */
  auditsRemoved: 0;
  failures: Array<{ table: "error_logs"; message: string }>;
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

  // Intentionally do not delete audit_log. Retention of access/security/
  // administrative evidence requires an approved policy. The same safeguard
  // applies to moderation_logs, bookings, leads, UTR ledger and payout evidence.
  return result;
}
