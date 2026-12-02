// db/repo/notifications.ts — Notifications data access
//
// Drizzle-backed replacement for lib/notifications.ts (which was
// Firestore-backed). Same API surface so the rest of the codebase
// doesn't need to change.

import { eq, and, desc, sql } from "drizzle-orm";
import { getDb } from "../client";
import { notifications } from "../schema";
import { generateId } from "@/lib/id";

export interface NotificationPayload {
  uid:        string;
  type:       "booking_created" | "booking_confirmed" | "booking_cancelled"
            | "utr_submitted"   | "venue_approved"   | "venue_rejected"
            | "kyc_approved"    | "general";
  title:      string;
  message:    string;
  link?:      string;
  venueId?:   string;
  bookingId?: string;
}

export async function dispatchNotification(p: NotificationPayload): Promise<void> {
  const db = getDb();
  const notifId = generateId("notif");
  try {
    await db.insert(notifications).values({
      id:        notifId,
      uid:       p.uid,
      type:      p.type,
      title:     p.title,
      message:   p.message,
      link:      p.link ?? null,
      venueId:   p.venueId ?? null,
      bookingId: p.bookingId ?? null,
      read:      false,
    });
  } catch (err) {
    console.error(`[notifications] failed to insert for uid=${p.uid}`, err);
    throw err;
  }

  // Best-effort: also push via FCM (if the user has a token).
  // NOTE: FCM integration is left as a TODO; the in-app inbox above is
  // the canonical source of truth. Add a `fcm_token` column on users and
  // call admin.messaging().send() here when ready.
  try {
    // Reserved for future FCM push.
  } catch (err) {
    console.warn(`[notifications] FCM push failed for uid=${p.uid}:`, err);
  }
}

export async function listNotifications(uid: string, limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.uid, uid))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function markNotificationRead(notifId: string, uid: string): Promise<void> {
  // FIX LOW-6: defensive. Reject orphan/corrupt notif docs, log cross-tenant attempts.
  const db = getDb();
  const row = await db
    .select({ uid: notifications.uid })
    .from(notifications)
    .where(eq(notifications.id, notifId))
    .limit(1);
  if (row.length === 0) {
    console.warn(`[markNotificationRead] Notif ${notifId} not found for uid=${uid}`);
    return;
  }
  const ownerUid = row[0]?.uid;
  if (!ownerUid) {
    console.error(`[markNotificationRead] Orphan/corrupt notif ${notifId} — missing uid field`);
    return;
  }
  if (ownerUid !== uid) {
    console.warn(`[markNotificationRead] Cross-tenant attempt: uid=${uid} tried to read notif owned by ${ownerUid}`);
    return;
  }
  await db
    .update(notifications)
    .set({ read: true })
    .where(and(eq(notifications.id, notifId), eq(notifications.uid, uid)));
}

export async function markAllRead(uid: string): Promise<void> {
  try {
    const db = getDb();
    await db
      .update(notifications)
      .set({ read: true })
      .where(and(eq(notifications.uid, uid), eq(notifications.read, false)));
  } catch (err) {
    // FIX MED-3: log instead of swallow.
    console.error(`[markAllRead] Failed for uid=${uid}`, err);
  }
}

export async function getUnreadCount(uid: string): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.uid, uid), eq(notifications.read, false)));
  return Number(rows[0]?.count ?? 0);
}

export interface CreateErrorLogInput {
  message:    string;
  stack?:     string | null;
  digest?:    string | null;
  url?:       string | null;
  category?:  string;
  userAgent?: string | null;
  ip?:        string | null;
  userId?:    string | null;
  extra?:     Record<string, unknown>;
}

export async function createErrorLog(input: CreateErrorLogInput): Promise<string> {
  const db = getDb();
  const { errorLogs } = await import("../schema");
  const id = `err_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(errorLogs).values({
    id,
    message:    input.message,
    stack:      input.stack ?? null,
    digest:     input.digest ?? null,
    url:        input.url ?? null,
    category:   input.category ?? "general",
    userAgent:  input.userAgent ?? null,
    ip:         input.ip ?? null,
    userId:     input.userId ?? null,
    extra:      input.extra ?? null,
  });
  return id;
}
