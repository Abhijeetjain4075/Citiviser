import "server-only";
// lib/firebaseAdmin.ts — server-only, NEVER import on the client
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore, FieldValue }     from "firebase-admin/firestore";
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

export const adminDb      = getFirestore(adminApp);
export const adminAuth    = getAuth(adminApp);
export const adminStorage = getStorage(adminApp);
export { FieldValue };
export default adminApp;

