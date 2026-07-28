// lib/firebase.ts — Firebase Auth client SDK (runs in browser)
//
// Citiviser now uses Postgres (Neon) for ALL data. We keep Firebase
// only for AUTH (Google + Phone + Email providers). Anything that
// used to import `db` (Firestore) should now go through db/repo
// (Drizzle) via an API route or server action.
//
// This file deliberately no longer exports `db` (Firestore).
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, GoogleAuthProvider }    from "firebase/auth";
import { getStorage }                     from "firebase/storage";

// FIX: Fail loudly at module load if required public env vars are missing
// instead of passing `undefined` into Firebase (which would produce a
// confusing "Firebase: Error (auth/invalid-api-key)" only when the user
// actually tries to sign in). The new initializer logs a single, structured
// error and stops the app from booting. The previous build-time `!` asserts
// were erased by the TS compiler and the runtime ended up calling
// `initializeApp({ apiKey: undefined, ... })`.
const requiredEnv = {
  apiKey:            process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain:        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
} as const;

const missingKeys = (Object.entries(requiredEnv) as [string, string | undefined][])
  .filter(([, v]) => !v)
  .map(([k]) => k);

if (missingKeys.length > 0) {
  // Throwing here short-circuits the module evaluation; the user sees a
  // visible build/runtime error rather than a silent half-broken app.
  // Note: NEXT_PUBLIC_* vars are inlined at build time, so a missing var
  // shows up here as `undefined` immediately on the deployed bundle too.
  throw new Error(
    `[firebase.ts] Missing required NEXT_PUBLIC_FIREBASE_* env vars: ${missingKeys.join(", ")}. ` +
    `Add them to your Vercel project settings (Settings → Environment Variables) and redeploy.`
  );
}

const firebaseConfig = requiredEnv;

// Prevent duplicate initialisation in hot-reload (dev)
const app      = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth     = getAuth(app);
export const storage  = getStorage(app);
export const gProvider = new GoogleAuthProvider();
gProvider.setCustomParameters({ prompt: "select_account" });

/**
 * @deprecated Firestore is no longer the database. Citiviser is on
 * Postgres (Drizzle/Neon). Any client-side usage of this stub will
 * throw a clear error so the migration is impossible to miss.
 *
 * To port a file:
 *   1. Replace `import { db } from "@/lib/firebase"` with an
 *      `import { useEffect, useState } from "react"`.
 *   2. Replace `getDoc(doc(db, ...))` with `fetch("/api/...")`.
 *   3. See docs/POSTGRES.md for the full pattern.
 *
 * The `as never` cast here keeps tsc happy on call sites like
 * `doc(db, "venues", id)` while the proxy throws at runtime. This is
 * a temporary shim during the migration.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const db: any = new Proxy({} as any, {
  get() {
    throw new Error(
      "[firebase] 'db' (Firestore) was removed when Citiviser migrated to " +
      "Postgres. Use API routes + SWR on the client. See docs/POSTGRES.md."
    );
  },
});

export default app;
