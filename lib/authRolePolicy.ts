/**
 * Explicitly allow only known non-admin roles to be promoted to host.
 * Unknown role strings fail closed so future roles cannot be silently replaced.
 */
export function canAssignHostRole(currentRole: string | null | undefined): boolean {
  return currentRole == null || currentRole === "customer" || currentRole === "host";
}
