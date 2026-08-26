import "server-only";
// lib/firebaseAdmin.ts — server-only, NEVER import on the client
//
// Citiviser now uses Postgres (Supabase) for ALL data. We keep the
// Firebase Admin SDK ONLY for:
//   1. Storage (legacy image assets)
//
// LAZY INITIALIZATION (critical): this module previously ran initAdmin()
// at import time and THREW when FIREBASE_ADMIN_* vars were missing or
// malformed — which didn't just break one route, it crashed `next build`
// page-data collection for every page that transitively imported it, and
// could take down unrelated production code paths on a cold start. Now a
// missing/invalid credential returns null and each accessor degrades
// explicitly. Callers must null-check.

import { initializeApp, getApps, cert, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getStorage, type Storage } from "firebase-admin/storage";

let _app: App | null = null;
let _initAttempted = false;

function initAdmin(): App | null {
  if (_initAttempted) return _app;
  _initAttempted = true;

  try {
    if (getApps().length > 0) {
      _app = getApps()[0]!;
      return _app;
    }

    const raw        = process.env.FIREBASE_ADMIN_PRIVATE_KEY ?? "";
    const privateKey = raw.replace(/\\n/g, "\n");
    const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
    const projectId   = process.env.FIREBASE_ADMIN_PROJECT_ID;

    if (!privateKey || !clientEmail || !projectId) {
      console.warn(
        "[firebaseAdmin] Missing env vars (FIREBASE_ADMIN_PROJECT_ID / " +
        "CLIENT_EMAIL / PRIVATE_KEY). Legacy Firebase features are disabled."
      );
      return null;
    }

    _app = initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    });
    return _app;
  } catch (err) {
    console.error("[firebaseAdmin] init failed (disabling legacy features):",
      err instanceof Error ? err.message : err);
    return null;
  }
}

/** Firebase Admin Auth, or null when credentials are unavailable. */
export function getAdminAuth(): Auth | null {
  const app = initAdmin();
  return app ? getAuth(app) : null;
}

/** Firebase Admin Storage, or null when credentials are unavailable. */
export function getAdminStorage(): Storage | null {
  const app = initAdmin();
  return app ? getStorage(app) : null;
}

/**
 * @deprecated Firestore is no longer the database. Use db/repo/*
 * (Drizzle / Postgres) instead. This shim throws a clear error so
 * any leftover Firestore usage fails loudly during the migration.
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
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const FieldValue: any = {
  serverTimestamp: () => new Date(),
  increment:       (n: number) => ({ __increment: n }),
  arrayUnion:      (v: unknown) => ({ __arrayUnion: v }),
  arrayRemove:     (v: unknown) => ({ __arrayRemove: v }),
};

/**
 * @deprecated Lazy accessors replaced eager exports. Import
 * `getAdminAuth()` / `getAdminStorage()` and handle null instead.
 */
export default function getAdminApp(): App | null { return initAdmin(); }
