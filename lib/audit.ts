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

import { getDb } from "@/db/client";
import { auditLog } from "@/db/schema";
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
}

export async function audit(entry: AuditEntry): Promise<void> {
  try {
    const db = getDb();
    const ip = entry.request ? getClientIP(entry.request) : null;
    const ua = entry.request?.headers.get("user-agent") ?? null;

    await db.insert(auditLog).values({
      id:         generateId("audit"),
      actorUid:   entry.actor.uid ?? null,
      actorEmail: entry.actor.email ?? null,
      action:     entry.action,
      targetType: entry.target.type,
      targetId:   entry.target.id,
      ip,
      userAgent:  ua,
      metadata:   entry.metadata ?? null,
    });
  } catch (err) {
    // Audit-log failures MUST NOT break the user-facing action.
    // We capture the failure to Sentry so the team can investigate.
    console.error("[audit] failed to write:", err);
    await captureException(err, { audit: entry });
  }
}

/**
 * Read recent audit entries (admin-only).
 */
export async function readRecentAudit(limit = 100, actionPrefix?: string) {
  const { desc, like, sql } = await import("drizzle-orm");
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 200));
  const q = db.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(safeLimit);
  if (actionPrefix) {
    const escaped = actionPrefix.replace(/[%_\\]/g, (m) => `\\${m}`);
    return q.where(like(auditLog.action, `${escaped}%`));
  }
  return q;
}
