// lib/authPolicy.ts — one authorization contract for every caller path.
//
// Before this module existed, three places decided "is this caller an admin"
// with three slightly different expressions:
//   • lib/auth.ts        app_metadata.role OR (verified email is bootstrap)
//   • lib/supabase/mirror.ts  claims.isAdmin OR (any email is bootstrap)   ← defect
//   • proxy.ts           app_metadata.role OR (verified claim is bootstrap)
// The mirror could therefore write is_admin/is_host for an account whose email
// matched the bootstrap address but was not verified.
//
// The rule now lives here and nowhere else:
//   admin  = server-authored app_metadata.role === "admin"
//            OR (the authoritative Auth email is confirmed AND it is the
//                configured bootstrap address)
//   host   = admin OR server-authored app_metadata.role === "host"
//   else   = customer
//
// A client-supplied value never takes part. `app_metadata` is written only by
// Supabase Auth (service role) and is not user-editable.

import { isBootstrapAdmin } from "./authCookies";

export type AppRole = "customer" | "host" | "admin";

export interface RoleFacts {
  /** Server-authored role from Supabase Auth `app_metadata.role`. */
  appMetadataRole?: string | null;
  /** Authoritative email from the Auth user record, not the token. */
  email?: string | null;
  /** True only when the Auth record has a confirmation timestamp. */
  emailVerified: boolean;
}

export interface Roles {
  isAdmin: boolean;
  isHost: boolean;
  role: AppRole;
}

export function resolveRoles(facts: RoleFacts): Roles {
  const role = facts.appMetadataRole ?? null;
  const verifiedBootstrap =
    facts.emailVerified === true && isBootstrapAdmin(facts.email);

  const isAdmin = role === "admin" || verifiedBootstrap;
  const isHost = isAdmin || role === "host";

  return {
    isAdmin,
    isHost,
    role: isAdmin ? "admin" : isHost ? "host" : "customer",
  };
}
