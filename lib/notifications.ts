import "server-only";
// lib/notifications.ts — Central notification dispatcher
// Writes to Firestore notifications collection (real-time bell)
// AND sends email + SMS if user has those enabled in their preferences.
// All operations are non-critical: failures are silently caught so the
// main booking/venue server action is never blocked by a notification error.
// FIX: writeInApp() now uses FieldValue.serverTimestamp() instead of
//      new Date().toISOString() for `createdAt`. Using a plain JS string
//      caused .orderBy("createdAt") to sort inconsistently versus all other
//      collections which use Firestore Timestamps. serverTimestamp() is also
//      timezone-safe and set by the Firestore server, not the calling machine.

import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { NotificationType } from "@/types";

import {
  emailBookingConfirmed,
  emailUtrReceived,
  emailNewBooking,
  emailBookingCancelled,
  emailVenueApproved,
  emailVenueRejected,
} from "@/lib/email";

import {
  smsBookingConfirmed,
  smsNewBooking,
  smsUtrReceived,
  smsVenueApproved,
  smsVenueRejected,
  smsBookingCancelled,
} from "@/lib/sms";

// ── Types ─────────────────────────────────────────────────────────────────────
interface NotifPayload {
  uid:   string;          // recipient's Firebase UID
  type:  NotificationType;
  title: string;
  body:  string;
  link?: string;
}

interface UserNotifPrefs {
  email:       string;
  displayName: string;
  emailNotifs: boolean;
  smsNotifs:   boolean;
  phone:       string;
}

// ── Look up user notification preferences ─────────────────────────────────────
async function getNotifPrefs(uid: string): Promise<UserNotifPrefs> {
  try {
    const snap = await adminDb.collection("users").doc(uid).get();
    const d    = snap.data() ?? {};
    return {
      email:       d.email       ?? "",
      displayName: d.displayName ?? "there",
      emailNotifs: d.emailNotifs !== false,  // default true
      smsNotifs:   d.smsNotifs   === true,   // default false
      phone:       d.phone       ?? "",
    };
  } catch {
    return { email: "", displayName: "there", emailNotifs: false, smsNotifs: false, phone: "" };
  }
}

// ── Write in-app notification to Firestore ────────────────────────────────────
async function writeInApp(payload: NotifPayload): Promise<void> {
  await adminDb.collection("notifications").add({
    uid:       payload.uid,
    type:      payload.type,
    title:     payload.title,
    body:      payload.body,
    link:      payload.link ?? null,
    read:      false,
    // FIX: Changed from new Date().toISOString() (a plain JS string) to
    // FieldValue.serverTimestamp() (a proper Firestore Timestamp).
    // This makes .orderBy("createdAt") consistent across all collections
    // and ensures the timestamp is set by Firestore's server clock,
    // not the potentially-drifted serverless function clock.
    createdAt: FieldValue.serverTimestamp(),
  });
}

// ── Main export: dispatch a notification event ─────────────────────────────────
// Each event type drives different email/SMS templates.
// The `data` object carries event-specific fields.

export async function dispatchNotification(
  payload: NotifPayload,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data:    Record<string, any> = {},
): Promise<void> {
  try {
    // 1. Always write in-app notification first (powers the bell)
    await writeInApp(payload);

    // 2. Fetch user preferences
    const prefs = await getNotifPrefs(payload.uid);

    // 3. Email dispatch per event type
    if (prefs.emailNotifs && prefs.email) {
      await dispatchEmail(payload.type, prefs, data);
    }

    // 4. SMS dispatch per event type
    if (prefs.smsNotifs && prefs.phone) {
      await dispatchSms(payload.type, prefs, data);
    }
  } catch { /* non-critical — never throw */ }
}

// ── Email routing ─────────────────────────────────────────────────────────────
async function dispatchEmail(
  type:  NotificationType,
  prefs: UserNotifPrefs,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  d:     Record<string, any>,
): Promise<void> {
  try {
    switch (type) {
      case "booking_confirmed":
        await emailBookingConfirmed({
          to:          prefs.email,
          guestName:   prefs.displayName,
          venueName:   d.venueName    ?? "",
          eventDate:   d.eventDate    ?? "",
          timeSlot:    d.timeSlot     ?? "",
          totalAmount: d.totalAmount  ?? 0,
          bookingId:   d.bookingId    ?? "",
        });
        break;

      case "utr_submitted":
        await emailUtrReceived({
          to:          prefs.email,
          ownerName:   prefs.displayName,
          guestName:   d.guestName    ?? "",
          venueName:   d.venueName    ?? "",
          eventDate:   d.eventDate    ?? "",
          utr:         d.utr          ?? "",
          totalAmount: d.totalAmount  ?? 0,
        });
        break;

      case "booking_created":
        await emailNewBooking({
          to:          prefs.email,
          ownerName:   prefs.displayName,
          guestName:   d.guestName    ?? "",
          venueName:   d.venueName    ?? "",
          eventDate:   d.eventDate    ?? "",
          guestPhone:  d.guestPhone   ?? "",
          totalAmount: d.totalAmount  ?? 0,
        });
        break;

      case "booking_cancelled":
        await emailBookingCancelled({
          to:        prefs.email,
          ownerName: prefs.displayName,
          guestName: d.guestName  ?? "",
          venueName: d.venueName  ?? "",
          eventDate: d.eventDate  ?? "",
          reason:    d.reason     ?? "Cancelled by guest",
        });
        break;

      case "venue_approved":
        await emailVenueApproved({
          to:        prefs.email,
          ownerName: prefs.displayName,
          venueName: d.venueName  ?? "",
          venueSlug: d.venueSlug  ?? "",
        });
        break;

      case "venue_rejected":
        await emailVenueRejected({
          to:        prefs.email,
          ownerName: prefs.displayName,
          venueName: d.venueName  ?? "",
          reason:    d.reason     ?? "Listing did not meet quality standards",
        });
        break;

      default:
        break;
    }
  } catch { /* email errors are non-critical */ }
}

// ── SMS routing ───────────────────────────────────────────────────────────────
async function dispatchSms(
  type:  NotificationType,
  prefs: UserNotifPrefs,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  d:     Record<string, any>,
): Promise<void> {
  try {
    switch (type) {
      case "booking_confirmed":
        await smsBookingConfirmed({
          phone:     prefs.phone,
          guestName: prefs.displayName,
          venueName: d.venueName ?? "",
          eventDate: d.eventDate ?? "",
        });
        break;

      case "booking_created":
        await smsNewBooking({
          phone:     prefs.phone,
          ownerName: prefs.displayName,
          venueName: d.venueName  ?? "",
          guestName: d.guestName  ?? "",
          eventDate: d.eventDate  ?? "",
        });
        break;

      case "utr_submitted":
        await smsUtrReceived({
          phone:     prefs.phone,
          ownerName: prefs.displayName,
          utr:       d.utr        ?? "",
          venueName: d.venueName  ?? "",
        });
        break;

      case "venue_approved":
        await smsVenueApproved({
          phone:     prefs.phone,
          ownerName: prefs.displayName,
          venueName: d.venueName  ?? "",
        });
        break;

      case "venue_rejected":
        await smsVenueRejected({
          phone:     prefs.phone,
          ownerName: prefs.displayName,
          venueName: d.venueName  ?? "",
        });
        break;

      case "booking_cancelled":
        await smsBookingCancelled({
          phone:     prefs.phone,
          name:      prefs.displayName,
          venueName: d.venueName  ?? "",
          eventDate: d.eventDate  ?? "",
        });
        break;

      default:
        break;
    }
  } catch { /* SMS errors are non-critical */ }
}

// ── Mark a single notification read (used by server action) ───────────────────
export async function markNotificationRead(notifId: string, uid: string): Promise<void> {
  // FIX LOW-6: defensive read. Previously, a corrupt notification doc
  // (no `uid` field, or `uid === null`) would slip through the
  // `snap.data()?.uid !== uid` check because `null !== uid` is true,
  // and the next call would 200 even for notifs the caller didn't own.
  // We now reject any doc that's missing the `uid` field, and log
  // (instead of swallow) failures so ops can see auth drift.
  try {
    const ref  = adminDb.collection("notifications").doc(notifId);
    const snap = await ref.get();
    if (!snap.exists) {
      console.warn(`[markNotificationRead] Notif ${notifId} not found for uid=${uid}`);
      return;
    }
    const data = snap.data();
    if (!data || typeof data.uid !== "string" || data.uid.length === 0) {
      console.error(`[markNotificationRead] Orphan/corrupt notif ${notifId} — missing uid field`);
      return;
    }
    if (data.uid !== uid) {
      console.warn(`[markNotificationRead] Cross-tenant attempt: uid=${uid} tried to read notif owned by ${data.uid}`);
      return;
    }
    await ref.update({ read: true });
  } catch (err) {
    console.error(`[markNotificationRead] uid=${uid} notif=${notifId}`, err);
  }
}

// ── Mark ALL notifications read for a user ────────────────────────────────────
export async function markAllRead(uid: string): Promise<void> {
  try {
    const snap = await adminDb.collection("notifications")
      .where("uid",  "==", uid)
      .where("read", "==", false)
      .get();
    const batch = adminDb.batch();
    snap.docs.forEach(d => batch.update(d.ref, { read: true }));
    await batch.commit();
  } catch (err) {
    // FIX: Log the failure instead of swallowing it silently. The previous
    // behaviour made the (uid, read, createdAt) composite-index requirement
    // a silent failure mode — if the index was missing or the deploy lagged,
    // the user would see "all caught up" forever with no signal. A single
    // server-side log line is enough for ops to diagnose.
    console.error("[markAllRead] Failed for uid=", uid, err);
  }
}

// ── Log client-side errors to Firestore for developer review ──────────────────
// Called from the GlobalErrorBoundary via the /api/log-error route
export async function logError(payload: {
  message:   string;
  stack?:    string;
  url?:      string;
  uid?:      string;
  createdAt: string;
}): Promise<void> {
  try {
    await adminDb.collection("errorLogs").add({
      ...payload,
      serverTimestamp: FieldValue.serverTimestamp(),
    });
  } catch { /* never rethrow */ }
}
