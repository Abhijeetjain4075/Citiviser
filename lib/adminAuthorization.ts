// lib/adminAuthorization.ts — the single server-side administrator contract.
//
// Every administrator page, Server Action and API route authorizes through
// `authorizeAdmin()`. The contract is:
//   1. Verify the Supabase session and the canonical profile (lib/auth.ts).
//   2. Re-read the live Auth role, so a stale JWT cannot keep a demoted
//      administrator working.
//   3. Separate read-only moderation from high-impact operations. High-impact
//      operations require a multi-factor session when the account has MFA
//      enrolled, or when ADMIN_REQUIRE_MFA=true.
//   4. Never trust UI hiding, database mirror flags or client fields.
//
// The policy is a pure function so the test matrix can prove it without a
// database or an Auth server.

import "server-only";
import { AuthError, requireAdmin, type Caller } from "@/lib/auth";

export type AdminRisk = "read" | "moderate" | "high";

export interface AdminAuthorization {
  caller: Caller;
  risk: AdminRisk;
  assuranceLevel: Caller["assuranceLevel"];
  /** True when this action required a multi-factor session. */
  mfaEnforced: boolean;
}

export interface MfaPolicyInput {
  risk: AdminRisk;
  assuranceLevel: Caller["assuranceLevel"];
  mfaEnrolled: boolean;
  /** `ADMIN_REQUIRE_MFA` — "true" forces AAL2 for every high-risk action. */
  requireMfaEnv: string | undefined;
  /**
   * When true, the action requires AAL2 in every case, even when the
   * account has no enrolled MFA factor. Used for role grant/revoke, which
   * must never run for a password-only session.
   */
  forceAal2?: boolean;
}

export interface MfaPolicyDecision {
  enforced: boolean;
  satisfied: boolean;
}

/**
 * High-impact actions need AAL2 when:
 *   • the administrator has enrolled a verified MFA factor (no downgrade
 *     after enrolment), or
 *   • the deployment sets ADMIN_REQUIRE_MFA=true.
 * Accounts without any enrolled factor are not locked out; the decision is
 * recorded in the audit row so the gap stays visible.
 */
export function evaluateAdminMfaPolicy(input: MfaPolicyInput): MfaPolicyDecision {
  if (input.risk !== "high") return { enforced: false, satisfied: true };
  const enforced =
    input.forceAal2 === true ||
    input.requireMfaEnv === "true" ||
    input.mfaEnrolled;
  return { enforced, satisfied: !enforced || input.assuranceLevel === "aal2" };
}

/**
 * Authorize an administrator for a given risk level.
 *
 * `read` and `moderate` are safe moderation reads/updates. `high` covers
 * irreversible or privilege-changing operations: role grant/revoke, ownership
 * decisions, hard deletes, money changes and publication.
 */
export async function authorizeAdmin(
  options: { risk?: AdminRisk; minAssurance?: "aal1" | "aal2" } = {},
): Promise<AdminAuthorization> {
  const risk = options.risk ?? "read";
  const caller = await requireAdmin(
    options.minAssurance === "aal2" ? { minAssurance: "aal2" } : {},
  );
  const decision = evaluateAdminMfaPolicy({
    risk,
    assuranceLevel: caller.assuranceLevel,
    mfaEnrolled: caller.mfaEnrolled,
    requireMfaEnv: process.env.ADMIN_REQUIRE_MFA,
    forceAal2: options.minAssurance === "aal2",
  });
  if (!decision.satisfied) {
    console.warn("[adminAuth] denied high-risk action: multi-factor session required;", {
      assuranceLevel: caller.assuranceLevel,
    });
    throw new AuthError("Multi-factor authentication is required for this action.", "MFA_REQUIRED");
  }
  return {
    caller,
    risk,
    assuranceLevel: caller.assuranceLevel,
    mfaEnforced: decision.enforced,
  };
}

/**
 * Cross-origin guard for administrator API routes.
 *
 * Browsers always send `Origin` on cross-origin POST/PATCH with credentials,
 * and send `Sec-Fetch-Site: cross-site`. Cookies are SameSite=Lax, so this is
 * defence in depth against CSRF and a wrong-origin call. A missing Origin
 * (server-to-server, tests) is allowed; a present but different Origin is not.
 */
export function isCrossOriginRequest(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "cross-site") return true;

  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin !== new URL(request.url).origin;
  } catch {
    return true;
  }
}
