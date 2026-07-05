import "server-only";
// lib/auth.ts — server-side auth utilities only
//
// FIX (multi-admin, per docs/TRD.md §12 risk flag): admin access previously
// depended entirely on a single hardcoded ADMIN_EMAIL match -- a single
// point of failure with no path to a second admin without a code change
// and redeploy.
//
// Now checks Firebase custom claims (decoded.admin === true) as the
// primary mechanism, set via app/actions/admin.ts's setAdminClaim().
// (Corrected: an earlier version of this comment referenced a
// lib/adminClaims.ts that was never actually created — the real
// implementation lives in app/actions/admin.ts, verified working.)
// The ADMIN_EMAIL env var match is KEPT as a bootstrap fallback, deliberately:
// before any custom claim has ever been set, someone has to be able to
// grant the very first one, and losing every custom claim (however
// unlikely) shouldn't mean permanently losing admin access to the
// platform. This is a redundancy, not a security hole -- ADMIN_EMAIL
// remains a server-only env var, never client-supplied or trusted from
// request input.
import { cookies }   from "next/headers";
import { adminAuth } from "@/lib/firebaseAdmin";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "";

if (!ADMIN_EMAIL) {
  console.error(
    "[auth.ts] WARNING: ADMIN_EMAIL environment variable is not set. " +
    "The bootstrap admin fallback is disabled -- admin access now depends " +
    "entirely on custom claims already being set on at least one account."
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
  if (!user) throw new Error("Unauthorised: Admin access required.");

  const hasAdminClaim   = user.admin === true;
  const isBootstrapAdmin = !!ADMIN_EMAIL && user.email === ADMIN_EMAIL;

  if (!hasAdminClaim && !isBootstrapAdmin) {
    throw new Error("Unauthorised: Admin access required.");
  }
  return user;
}

export async function requireAuth() {
  const user = await getServerUser();
  if (!user) throw new Error("Unauthorised: Please sign in.");
  return user;
}

// FIX: isAdmin() previously only checked email equality. No callers existed
// elsewhere in the codebase (verified before this change), so the signature
// is updated cleanly to accept a decoded-token-shaped object and check both
// the custom claim and the bootstrap email, matching requireAdmin()'s logic.
export function isAdmin(user: { email?: string | null; admin?: boolean } | null | undefined): boolean {
  if (!user) return false;
  if (user.admin === true) return true;
  return !!ADMIN_EMAIL && user.email === ADMIN_EMAIL;
}
