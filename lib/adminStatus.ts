// lib/adminStatus.ts — client-side admin status resolution.
//
// The server-verified admin result is valid only for the user it was fetched
// for. Tying it to the user id prevents a stale "true" from a previous
// account briefly exposing admin UI after an account switch.

export interface ServerAdminResult {
  userId: string;
  isAdmin: boolean;
}

export function resolveClientAdminStatus(
  user: { id: string } | null,
  claimIsAdmin: boolean,
  serverAdmin: ServerAdminResult | null,
): boolean {
  // app_metadata.role === "admin" is verified by Supabase claims and is
  // safe to trust immediately.
  if (claimIsAdmin) return true;
  if (!user || !serverAdmin) return false;
  // A result fetched for a different account must never apply.
  if (serverAdmin.userId !== user.id) return false;
  return serverAdmin.isAdmin;
}