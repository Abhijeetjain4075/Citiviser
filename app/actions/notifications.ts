"use server";
// app/actions/notifications.ts — Server actions for notification management

import { markNotificationRead, markAllRead } from "@/lib/notifications";
import { requireAuth }                        from "@/lib/auth";
import type { ActionResult }                  from "@/types";

// ── Mark one notification as read ─────────────────────────────────────────────
export async function markRead(notifId: string): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    await markNotificationRead(notifId, user.uid);
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}

// ── Mark all notifications as read ────────────────────────────────────────────
export async function markAllNotificationsRead(): Promise<ActionResult> {
  try {
    const user = await requireAuth();
    await markAllRead(user.uid);
    return { success: true };
  } catch (e: unknown) {
    return { success: false, error: e instanceof Error ? e.message : "Failed." };
  }
}

