import "server-only";
// lib/auth.ts — server-side auth utilities only
// FIX: Removed hardcoded admin email fallback. The app now fails loudly at startup
// if ADMIN_EMAIL is not configured, rather than silently using a baked-in email
// that leaks the real admin identity into source code.
// Ensure ADMIN_EMAIL is set in your Vercel environment variables.
import { cookies }   from "next/headers";
import { adminAuth } from "@/lib/firebaseAdmin";

// FIX: No fallback ?? "..." — forces the env var to be explicitly set.
// If missing, requireAdmin() and isAdmin() will simply never grant admin access,
// preventing any accidental elevation rather than silently using a hardcoded identity.
const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "";

// Warn loudly at cold-start if the env var is missing, so it's caught immediately
if (!ADMIN_EMAIL) {
  console.error(
    "[auth.ts] CRITICAL: ADMIN_EMAIL environment variable is not set. " +
    "Admin routes and blog deletion will be inaccessible until this is configured."
  );
}

export async function getServerUser() {
  try {
    const cookieStore = await cookies();
    const token       = cookieStore.get("citiviser_token")?.value;
    if (!token) return null;
    const decoded = await adminAuth.verifyIdToken(token);
    return decoded;
  } catch {
    return null;
  }
}

export async function requireAdmin() {
  const user = await getServerUser();
  // FIX: If ADMIN_EMAIL is empty (env var missing), this check always fails,
  // which is the safe default — no one gets admin access rather than everyone does.
  if (!user || !ADMIN_EMAIL || user.email !== ADMIN_EMAIL) {
    throw new Error("Unauthorised: Admin access required.");
  }
  return user;
}

export async function requireAuth() {
  const user = await getServerUser();
  if (!user) throw new Error("Unauthorised: Please sign in.");
  return user;
}

export function isAdmin(email: string | null | undefined): boolean {
  // FIX: Returns false if ADMIN_EMAIL is not configured (safe default)
  return !!ADMIN_EMAIL && email === ADMIN_EMAIL;
}
