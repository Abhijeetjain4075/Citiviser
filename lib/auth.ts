import "server-only";
// lib/auth.ts — server-side auth utilities only
import { cookies }   from "next/headers";
import { adminAuth } from "@/lib/firebaseAdmin";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "therealabhijeetjain@gmail.com";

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
  if (!user || user.email !== ADMIN_EMAIL) {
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
  return email === ADMIN_EMAIL;
}

