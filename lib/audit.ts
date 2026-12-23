// lib/audit.ts — Audit log helper
//
// Append-only log of every privileged action. Required for SOC2 /
// ISO27001 / GDPR data-access accounting.
//
// Usage:
//   await audit({
//     actor:   { uid: caller.uid, email: caller.email },
//     action:  "venue.approve",
//     target:  { type: "venue", id: venueId },
//     metadata: { before: { status: "pending" }, after: { status: "published" } },
//     request,  // optional — pulls IP + user-agent
//   });
//
// Two write modes exist:
//   • auditTx(tx, entry) — MANDATORY privileged audit. Runs in the caller's
//     database transaction and throws on failure, so a privileged mutation
//     cannot commit without its audit row (F-048).
//   • audit(entry) — best-effort audit for non-critical telemetry. Kept for
//     historical callers; critical mutations must use auditTx.

import { getDb } from "@/db/client";
import { auditLog, type NewAuditLog } from "@/db/schema";
import { generateId } from "@/lib/id";
import { getClientIP } from "@/lib/rateLimit";
import { captureException } from "@/lib/sentry";

export interface AuditActor {
  uid?:   string;
  email?: string;
}

export interface AuditTarget {
  type: "venue" | "booking" | "lead" | "blog" | "user" | "system";
  id:   string;
}

export interface AuditEntry {
  actor:    AuditActor;
  action:   string;             // dotted: "venue.approve", "booking.cancel", etc.
  target:   AuditTarget;
  metadata?: Record<string, unknown>;
  request?: Request;            // optional — for IP + UA extraction
  /** Explicit request IP when no Request object is available. */
  ip?: string | null;
  /** Explicit user agent when no Request object is available. */
  userAgent?: string | null;
}

/** Minimal transactional executor contract needed to insert an audit row. */
export interface AuditTxExecutor {
  insert(table: typeof auditLog): {
    values(value: NewAuditLog): Promise<unknown>;
  };
}

function buildAuditRow(entry: AuditEntry): NewAuditLog {
  const ip = entry.ip ?? (entry.request ? getClientIP(entry.request) : null);
  const ua = entry.userAgent ?? entry.request?.headers.get("user-agent") ?? null;
  return {
    id:         generateId("audit"),
    actorUid:   entry.actor.uid ?? null,
    actorEmail: entry.actor.email ?? null,
    action:     entry.action,
    targetType: entry.target.type,
    targetId:   entry.target.id,
    ip,
    userAgent:  ua,
    metadata:   entry.metadata ?? null,
  };
}

/**
 * Mandatory audit write inside the caller's transaction. Throws on failure so
 * the privileged mutation rolls back. Do not wrap this in a swallowing catch.
 */
export async function auditTx(tx: AuditTxExecutor, entry: AuditEntry): Promise<void> {
  await tx.insert(auditLog).values(buildAuditRow(entry));
}

/**
 * Mandatory audit write outside a database transaction.
 *
 * Use this when the privileged mutation happens in another system (for
 * example Supabase Auth app_metadata). It THROWS on failure so the caller can
 * compensate the external change. Never wrap it in a swallowing catch.
 */
export async function auditMandatory(entry: AuditEntry): Promise<void> {
  const db = getDb();
  await db.insert(auditLog).values(buildAuditRow(entry));
}

/** Best-effort audit for non-critical callers. */
export async function audit(entry: AuditEntry): Promise<void> {
  try {
    const db = getDb();
    await db.insert(auditLog).values(buildAuditRow(entry));
  } catch (err) {
    // Non-critical audit failures must not break the user-facing action.
    // Mandatory privileged actions use auditTx inside their transaction.
    console.error("[audit] failed to write:", err);
    await captureException(err, { audit: entry });
  }
}

/**
 * Read recent audit entries (admin-only).
 */
export async function readRecentAudit(limit = 100, actionPrefix?: string) {
  const { desc, like } = await import("drizzle-orm");
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 200));
  const q = db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(safeLimit);
  if (actionPrefix) {
    const escaped = actionPrefix.replace(/[%_\\]/g, (m) => `\\${m}`);
    return q.where(like(auditLog.action, `${escaped}%`));
  }
  return q;
}
