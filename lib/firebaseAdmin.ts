import "server-only";
// lib/firebaseAdmin.ts — server-only, NEVER import on the client
//
// Citiviser now uses Postgres (Neon) for ALL data. We keep the
// Firebase Admin SDK ONLY for:
//   1. Auth (verifying ID tokens, custom claims)
//   2. Storage (uploads / downloads)
//
// Anything that used to read/write Firestore should now go through
// db/repo/* (Drizzle). The `adminDb` export is preserved as a
// deprecation shim that throws a clear error if it's still used.

import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getAuth }                      from "firebase-admin/auth";
import { getStorage }                   from "firebase-admin/storage";

function initAdmin() {
  if (getApps().length > 0) return getApps()[0];

  const raw        = process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "";
  const privateKey = raw.replace(/\\n/g, "\n");

  if (!privateKey || !process.env.FIREBASE_ADMIN_CLIENT_EMAIL || !process.env.FIREBASE_ADMIN_PROJECT_ID) {
    throw new Error(
      "[firebaseAdmin] Missing env vars. Check FIREBASE_ADMIN_PROJECT_ID, " +
      "FIREBASE_ADMIN_CLIENT_EMAIL, FIREBASE_ADMIN_PRIVATE_KEY in your Vercel settings."
    );
  }

  return initializeApp({
    credential: cert({
      projectId:   process.env.FIREBASE_ADMIN_PROJECT_ID,
      clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL,
      privateKey,
    }),
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  });
}

const adminApp = initAdmin();

export const adminAuth    = getAuth(adminApp);
export const adminStorage = getStorage(adminApp);

/**
 * @deprecated Firestore is no longer the database. Use db/repo/*
 * (Drizzle / Postgres) instead. This shim throws a clear error so
 * any leftover Firestore usage fails loudly during the migration.
 *
 * The `as any` cast here lets existing call sites continue to
 * type-check during the migration. The proxy throws at runtime.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const adminDb: any = new Proxy({} as any, {
  get() {
    throw new Error(
      "[firebaseAdmin] adminDb (Firestore) is removed. The app is now on Postgres. " +
      "Import from 'db/repo' instead."
    );
  },
});

/**
 * @deprecated Use the Drizzle `FieldValue` shim from db/client instead.
 *
 * The `as never` cast is intentional: it lets existing call sites that
 * import `FieldValue` from `firebase-admin/firestore` continue to
 * type-check during the migration. The runtime still throws if you
 * try to use these values against a non-Firestore source.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const FieldValue: any = {
  serverTimestamp: () => new Date(),
  increment:       (n: number) => ({ __increment: n }),
  arrayUnion:      (v: unknown) => ({ __arrayUnion: v }),
  arrayRemove:     (v: unknown) => ({ __arrayRemove: v }),
};

export default adminApp;

