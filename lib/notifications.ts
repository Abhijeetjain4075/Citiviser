// lib/notifications.ts — Re-export shim
//
// The canonical implementation is now in db/repo/notifications.ts
// (Drizzle / Postgres). This file is preserved so the rest of the
// codebase can keep importing from "@/lib/notifications" without
// changes after the Firestore → Postgres migration.
export {
  dispatchNotification,
  listNotifications,
  markNotificationRead,
  markAllRead,
  getUnreadCount,
} from "@/db/repo/notifications";
export type { NotificationPayload } from "@/db/repo/notifications";
