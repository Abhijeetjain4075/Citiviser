// lib/retention.ts — log retention purges (PII minimization)
//
// Policy (see SECURITY.md):
//   • error_logs — 30 days
//   • audit_log  — 365 days (SOC 2 evidence window; adjust per counsel)
//   • venue_verifications.case_reference — 365 days. The decision, fact,
//     reviewer and dates stay; the case reference to an external evidence
//     bundle is cleared (evidence minimisation).
//
// Enforced by GET /api/cron/retention, which vercel.json schedules daily.
// Previously this function existed with no caller at all, so the documented
// retention policy was never applied, and its counters were always 0 because
// postgres-js `DELETE` returns a row array, not an object with `.count`.
import { getSql } from "@/db/pool";

export interface RetentionResult {
  errors: number;
  audits: number;
  verificationEvidence: number;
  ok: boolean;
}

export async function purgeExpiredLogs(): Promise<RetentionResult> {
  const sql = getSql();
  let errors = 0;
  let audits = 0;
  let verificationEvidence = 0;
  let ok = true;

  try {
    // RETURNING 1 lets us count affected rows without a second query, and
    // without relying on a driver-specific `.count` property.
    const deletedErrors = await sql`DELETE FROM error_logs WHERE created_at < now() - interval '30 days' RETURNING 1`;
    errors = Array.isArray(deletedErrors) ? deletedErrors.length : 0;
  } catch (err) {
    ok = false;
    console.warn("[retention] error_logs purge failed:", err instanceof Error ? err.name : typeof err);
  }

  try {
    const deletedAudits = await sql`DELETE FROM audit_log WHERE created_at < now() - interval '365 days' RETURNING 1`;
    audits = Array.isArray(deletedAudits) ? deletedAudits.length : 0;
  } catch (err) {
    ok = false;
    console.warn("[retention] audit_log purge failed:", err instanceof Error ? err.name : typeof err);
  }

  try {
    const purgedEvidence = await sql`
      UPDATE venue_verifications
         SET case_reference = NULL,
             evidence_purged_at = now(),
             updated_at = now()
       WHERE case_reference IS NOT NULL
         AND created_at < now() - interval '365 days'
      RETURNING 1`;
    verificationEvidence = Array.isArray(purgedEvidence) ? purgedEvidence.length : 0;
  } catch (err) {
    ok = false;
    console.warn("[retention] verification evidence purge failed:", err instanceof Error ? err.name : typeof err);
  }

  return { errors, audits, verificationEvidence, ok };
}
