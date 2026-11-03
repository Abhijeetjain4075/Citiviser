const SCOPE_TOKEN = /^[A-Za-z0-9:_-]{1,128}$/;

const SCOPE_DESCRIPTIONS: Record<string, string> = {
  openid: "Identify your signed-in Citiviser account to link this connection.",
  offline_access: "Allow the connection to renew its access token without asking you to sign in again.",
  profile: "Share basic profile information with the requesting client.",
  email: "Share your email address with the requesting client.",
  phone: "Share your phone number with the requesting client.",
};

export function parseRequestedOAuthScopes(value: unknown): string[] {
  if (typeof value !== "string" || value.length > 2048) return [];
  const scopes = value.trim().split(/\s+/).filter(Boolean);
  const unique = new Set<string>();
  for (const scope of scopes) {
    if (!SCOPE_TOKEN.test(scope)) continue;
    unique.add(scope);
    if (unique.size >= 32) break;
  }
  return [...unique];
}

export function describeOAuthScope(scope: string): string {
  return SCOPE_DESCRIPTIONS[scope] ?? "Additional permission requested by this client. Review the client name and permission carefully.";
}

export function isSafeOAuthRedirectUrl(
  value: unknown,
  allowLocalhostHttp = false,
): value is string {
  if (typeof value !== "string" || value.length < 8 || value.length > 4096) return false;
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return false;
    if (url.protocol === "https:") return true;
    if (url.protocol !== "http:" || !allowLocalhostHttp) return false;
    return url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]" ||
      url.hostname === "::1";
  } catch {
    return false;
  }
}

const REQUIRED_MCP_SCOPES = ["openid", "offline_access"] as const;

export function hasRequiredMcpOAuthScopes(scopes: readonly string[]): boolean {
  return REQUIRED_MCP_SCOPES.every((required) => scopes.includes(required));
}

export function hasOnlySupportedMcpOAuthScopes(scopes: readonly string[]): boolean {
  return scopes.every((scope) => REQUIRED_MCP_SCOPES.includes(scope as typeof REQUIRED_MCP_SCOPES[number]));
}

export function isAllowedMcpOAuthScopeRequest(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 2048) return false;
  const requested = value.trim().split(/\s+/).filter(Boolean);
  if (requested.length === 0 || requested.length > 32) return false;
  if (requested.some((scope) => !SCOPE_TOKEN.test(scope))) return false;
  const unique = new Set(requested);
  return REQUIRED_MCP_SCOPES.every((scope) => unique.has(scope)) &&
    [...unique].every((scope) => REQUIRED_MCP_SCOPES.includes(scope as typeof REQUIRED_MCP_SCOPES[number]));
}
