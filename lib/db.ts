// lib/db.ts — Centralised database access layer.
//
// Provides:
//   • Soft-delete filters and soft-delete writes
//   • Schema version constant
//   • Standard timestamp stamping on every write
//   • Counter writes for "idempotent" increments
//
// Goal: every server action that touches a collection goes through
// this helper so we have a single place to audit the access patterns
// and a single place to add caching / telemetry later.

import { adminDb, FieldValue } from "@/lib/firebaseAdmin";
import type { FieldValue as FvType } from "firebase-admin/firestore";

export const SCHEMA_VERSION = 2;

const SOFT_DELETEABLE_COLLECTIONS = new Set([
  "venues", "leads", "bookings", "blogs", "users",
]);

/** Stamp standard fields onto an update payload. */
export function stampStandard(
  data: Record<string, unknown>,
  isCreate = false
): Record<string, unknown> {
  const now: FvType = FieldValue.serverTimestamp();
  return {
    ...data,
    ...(isCreate ? { createdAt: now } : {}),
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Soft-delete a document. Returns true if the delete succeeded. */
export async function softDelete(
  collection: string,
  id:        string
): Promise<boolean> {
  if (!SOFT_DELETEABLE_COLLECTIONS.has(collection)) {
    throw new Error(`[db] Refusing to soft-delete non-whitelisted collection: ${collection}`);
  }
  await adminDb.collection(collection).doc(id).update({
    deletedAt: FieldValue.serverTimestamp(),
    status:    "deleted",
  });
  return true;
}

/** Build a base query that excludes soft-deleted docs. */
export function liveOnly(collectionName: string) {
  return adminDb.collection(collectionName).where("deletedAt", "==", null);
}

/** Atomic counter increment (Firestore-side). */
export async function incrementCounter(
  collection: string,
  id:         string,
  field:      string,
  delta:      number
): Promise<void> {
  await adminDb.collection(collection).doc(id).set(
    { [field]: FieldValue.increment(delta) },
    { merge: true }
  );
}

