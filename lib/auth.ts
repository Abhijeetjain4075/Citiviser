// lib/auth.ts — Authentication & authorization (Supabase)
//
// Server authorization delegates token verification to Supabase Auth via
// getClaims(). This is compatible with both legacy symmetric JWTs and the
// current asymmetric signing-key system, including signing-key rotation.
//
// Authorization authority (do not weaken):
//   • Role comes from the CURRENT Supabase Auth user record
//     (`authUser.app_metadata.role`), not from the possibly stale JWT claim.
//     A demotion therefore takes effect on the next request instead of after
//     the access token expires.
//   • Bootstrap-admin matching by email needs a confirmed Auth email.
//   • `user_metadata`, cookies, headers and client fields are never authority.
//   • MFA state is read from the verified JWT (`aal`, `amr`) and the Auth
//     user's enrolled factors; callers decide the policy per risk level.

import "server-only";
import { ensureUserRow } from "@/lib/supabase/mirror";
import { getServerClaims, getServerUser } from "@/lib/supabase/server";
import { isBootstrapAdmin, getBootstrapAdminEmail } from "@/lib/authCookies";

export type AssuranceLevel = "aal1" | "aal2" | "unknown";

export interface Caller {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  isHost: boolean;
  name?: string;
  photo?: string;
  role?: string;
  /** Supabase authenticator assurance level from the verified token. */
  assuranceLevel: AssuranceLevel;
  /** Authenticator methods used for this session (JWT `amr`). */
  amr: string[];
  /** True when the Auth record has at least one verified MFA factor. */
  mfaEnrolled: boolean;
}

interface SupabaseClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  phone?: string;
  name?: string;
  picture?: string;
  role?: string;
  aal?: string;
  amr?: Array<{ method?: string } | string>;
  app_metadata?: { role?: string; provider?: string; [key: string]: unknown };
  user_metadata?: { name?: string; avatar_url?: string; full_name?: string; [key: string]: unknown };
}

function parseAssuranceLevel(value: unknown): AssuranceLevel {
  return value === "aal2" ? "aal2" : value === "aal1" ? "aal1" : "unknown";
}

function parseAmr(value: SupabaseClaims["amr"]): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      if (typeof entry === "string") return entry;
      return typeof entry?.method === "string" ? entry.method : "";
    })
    .map((method) => method.trim().toLowerCase())
    .filter((method) => method.length > 0)
    .slice(0, 10);
}

/**
 * The only role value that grants administrator access from Auth metadata.
 * Anything else (unknown strings, numbers, arrays, objects) is not admin.
 */
function authoritativeRole(appMetadata: unknown): string | null {
  if (!appMetadata || typeof appMetadata !== "object") return null;
  const role = (appMetadata as { role?: unknown }).role;
  return typeof role === "string" && role.trim().length > 0 ? role.trim() : null;
}

async function verify(): Promise<Caller> {
  const payload = (await getServerClaims()) as SupabaseClaims | null;
  if (!payload) throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");

  const uid = payload.sub;
  if (!uid) throw new AuthError("Token missing subject", "INVALID_TOKEN");

  // Supabase access tokens do not guarantee email_verified. Read the
  // authoritative Auth user record instead of trusting JWT or user_metadata.
  const authUser = await getServerUser();
  if (!authUser || authUser.id !== uid) {
    throw new AuthError("Missing or invalid authentication token", "UNAUTHENTICATED");
  }
  const emailVerified =
    authUser.email_confirmed_at != null || authUser.confirmed_at != null;

  // Role authority is the live Auth record. A stale JWT keeps working only
  // until this lookup, which happens on every privileged request.
  const liveRole = authoritativeRole(authUser.app_metadata);
  const mfaEnrolled = Array.isArray(authUser.factors)
    ? authUser.factors.some((factor: { status?: string }) => factor?.status === "verified")
    : false;

  // Bootstrap/admin by email requires a confirmed email on the authoritative
  // Auth user record. Role claims from app_metadata are issued by Supabase Auth.
  const authEmail = typeof authUser.email === "string" ? authUser.email : payload.email ?? null;
  const isAdmin =
    liveRole === "admin" ||
    (emailVerified && isBootstrapAdmin(authEmail));
  const isHost = isAdmin || liveRole === "host";

  const caller: Caller = {
    uid,
    email: authEmail,
    emailVerified,
    isAdmin,
    isHost,
    name: payload.user_metadata?.full_name ?? payload.user_metadata?.name ?? payload.name,
    photo: payload.user_metadata?.avatar_url ?? payload.picture,
    role: isAdmin ? "admin" : (isHost ? "host" : liveRole ?? undefined),
    assuranceLevel: parseAssuranceLevel((payload as { aal?: unknown }).aal),
    amr: parseAmr(payload.amr),
    mfaEnrolled,
  };

  try {
    await ensureUserRow({
      uid: caller.uid,
      email: caller.email,
      phone: payload.phone ?? null,
      name: caller.name,
      picture: caller.photo,
      emailVerified: caller.emailVerified,
      role: isAdmin ? "admin" : (isHost ? "host" : "customer"),
      isAdmin,
      isHost,
    });
  } catch (err) {
    // Profile creation is a prerequisite for operations backed by public.users
    // and its foreign keys. Never return an authenticated Caller when the
    // canonical profile mirror is absent or inconsistent. Avoid logging the
    // raw database error: drivers may include SQL, bind values, email, phone,
    // identifiers, hosts and connection details.
    const candidate = err as { code?: unknown; cause?: { code?: unknown } };
    const rawCode = candidate?.code ?? candidate?.cause?.code;
    const code = typeof rawCode === "string" && /^[0-9A-Z_]{1,16}$/.test(rawCode)
      ? rawCode
      : undefined;
    console.error("[auth] profile mirror failed; request blocked.", {
      errorName: err instanceof Error ? err.name : "UnknownError",
      ...(code ? { code } : {}),
    });
    throw new AuthError(
      "Account setup is temporarily unavailable. Please try again.",
      "PROFILE_SYNC_UNAVAILABLE",
    );
  }

  return caller;
}

export async function requireAuth(): Promise<Caller> { return verify(); }

/**
 * Require an administrator.
 *
 * `minAssurance: "aal2"` also requires a multi-factor authenticated session.
 * Never pass it for read-only moderation; see lib/adminAuthorization.ts for
 * the risk-based policy.
 */
export async function requireAdmin(options: { minAssurance?: "aal1" | "aal2" } = {}): Promise<Caller> {
  let c: Caller;
  try { c = await verify(); }
  catch (e) {
    console.warn("[auth] requireAdmin denied at verify:", e instanceof AuthError ? e.code : "UNKNOWN");
    throw e;
  }
  if (!c.isAdmin) {
    console.warn("[auth] requireAdmin denied: verified caller is not admin;", {
      emailVerified: c.emailVerified,
      role: c.role ?? null,
      bootstrapConfigured: getBootstrapAdminEmail() !== "",
    });
    throw new AuthError("Admin access required", "FORBIDDEN");
  }
  if (options.minAssurance === "aal2" && c.assuranceLevel !== "aal2") {
    console.warn("[auth] requireAdmin denied: multi-factor session required;", {
      assuranceLevel: c.assuranceLevel,
    });
    throw new AuthError("Multi-factor authentication is required for this action.", "MFA_REQUIRED");
  }
  return c;
}

export async function requireHostOrAdmin(): Promise<Caller> {
  const c = await verify();
  if (!c.isAdmin && !c.isHost) throw new AuthError("Host or admin access required", "FORBIDDEN");
  return c;
}

export async function getOptionalCaller(): Promise<Caller | null> {
  try { return await verify(); } catch { return null; }
}

export async function requireApiAuth(_request: Request): Promise<Caller | Response> {
  try { return await verify(); }
  catch (err) {
    if (err instanceof AuthError && err.code === "PROFILE_SYNC_UNAVAILABLE") {
      return new Response(JSON.stringify({
        ok: false,
        error: err.message,
        code: err.code,
      }), {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Retry-After": "30",
        },
      });
    }

    const message = err instanceof AuthError ? err.message : "Unauthorized";
    return new Response(JSON.stringify({
      ok: false,
      error: message,
      code: err instanceof AuthError ? err.code : "UNAUTHORIZED",
    }), {
      status: 401,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  }
}

export class AuthError extends Error {
  code: string;
  constructor(message: string, code: string) { super(message); this.name = "AuthError"; this.code = code; }
}
