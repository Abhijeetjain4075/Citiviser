const SCOPE_TOKEN = /^[A-Za-z0-9:_-]{1,128}$/;

const SCOPE_DESCRIPTIONS: Record<string, string> = {
  openid: "Identify your signed-in Citiviser account to link this connection.",
  offline_access: "Allow the connection to renew its access token without asking you to sign in again.",
  profile: "Share basic profile information with the requesting client.",
  email: "Share your email address with the requesting client.",
  phone: "Share your phone number with the requesting client.",
};

export function parseRequestedOAuthScopes(value: unknown): string[] {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return [];
  }

  const scopes = value.trim().split(/\s+/).filter(Boolean);
  if (
    scopes.length === 0 ||
    scopes.length > 32 ||
    scopes.some((scope) => !SCOPE_TOKEN.test(scope))
  ) {
    return [];
  }

  return [...new Set(scopes)];
}

export type OAuthGrantView = {
  id: string;
  client_id: string;
  client_name: string;
  scopes: string[];
  created_at: string;
  updated_at?: string;
};

export function normalizeOAuthGrant(value: unknown): OAuthGrantView | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const row = value as Record<string, unknown>;
  const client =
    row.client && typeof row.client === "object" && !Array.isArray(row.client)
      ? row.client as Record<string, unknown>
      : null;
  const clientId = typeof row.client_id === "string" && row.client_id.trim()
    ? row.client_id.trim()
    : typeof client?.id === "string" && client.id.trim()
    ? client.id.trim()
    : null;
  if (!clientId) return null;

  const clientName = typeof row.client_name === "string"
    ? row.client_name
    : typeof client?.name === "string"
    ? client.name
    : null;
  const scopes = Array.isArray(row.scopes)
    ? row.scopes.filter((scope): scope is string => typeof scope === "string").slice(0, 32)
    : [];

  return {
    id: typeof row.id === "string" && row.id.trim() ? row.id : clientId,
    client_id: clientId,
    client_name: clientName
      ? sanitizeOAuthClientName(clientName)
      : "Unknown application",
    scopes,
    created_at: typeof row.created_at === "string"
      ? row.created_at
      : typeof row.granted_at === "string"
      ? row.granted_at
      : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

export function sanitizeOAuthClientName(value: unknown): string {
  if (typeof value !== "string") return "Unknown application";

  const normalized = value
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, "")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .trim();

  return normalized.slice(0, 120) || "Unknown application";
}

export function displayRawOAuthScopeRequest(value: unknown): string {
  if (typeof value !== "string") {
    return "[Invalid non-string scope value]";
  }

  const visible = value.slice(0, 2048).replace(
    /[\u0000-\u001f\u007f]/g,
    (character) =>
      "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"),
  );
  if (value.length > 2048) {
    return visible +
      "\n[Display truncated at 2048 characters; the complete request is blocked.]";
  }
  return visible || "[Empty scope request]";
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

export function isMcpOAuthApprovalEnabled(value: unknown): boolean {
  return value === "true";
}

// The issuer advertises a phone scope, but the MCP integration does not need
// it. Consent is least-privilege: only the required OIDC scopes and the email
// and profile identity scopes are accepted.
const SUPPORTED_MCP_SCOPES = [
  ...REQUIRED_MCP_SCOPES,
  "profile",
  "email",
  // Phone is advertised by the issuer but is not required by this MCP integration.
  // Do not grant it merely because a client asks for it.
] as const;

export function hasRequiredMcpOAuthScopes(scopes: readonly string[]): boolean {
  return REQUIRED_MCP_SCOPES.every((required) => scopes.includes(required));
}

export function hasOnlySupportedMcpOAuthScopes(scopes: readonly string[]): boolean {
  return scopes.every((scope) =>
    SUPPORTED_MCP_SCOPES.includes(scope as typeof SUPPORTED_MCP_SCOPES[number])
  );
}

export function isAllowedMcpOAuthScopeRequest(value: unknown): boolean {
  const requested = parseRequestedOAuthScopes(value);
  return requested.length >= REQUIRED_MCP_SCOPES.length &&
    hasRequiredMcpOAuthScopes(requested) &&
    hasOnlySupportedMcpOAuthScopes(requested);
}

function isSafeRegisteredOAuthRedirectUri(
  value: unknown,
  allowLocalhostHttp = false,
): value is string {
  if (!isSafeOAuthRedirectUrl(value, allowLocalhostHttp)) return false;

  try {
    const url = new URL(value);
    // The consent response validator expects Supabase to append only OAuth
    // response parameters to the registered base URI. Reject query/hash
    // components before approval so the UI cannot approve a URI that it later
    // refuses to follow.
    return url.search.length === 0 && url.hash.length === 0;
  } catch {
    return false;
  }
}

export function isAllowedOAuthConsentApproval(
  scopeValue: unknown,
  redirectUri: unknown,
  allowLocalhostHttp = false,
): boolean {
  return isAllowedMcpOAuthScopeRequest(scopeValue) &&
    isSafeRegisteredOAuthRedirectUri(redirectUri, allowLocalhostHttp);
}

/**
 * Validate the redirect returned after a consent decision against the exact
 * registered callback shown to the user. Supabase returns the registered
 * base URI with OAuth response query parameters appended.
 */
export function isOAuthRedirectResponseForRegisteredUri(
  redirectUrl: unknown,
  registeredRedirectUri: unknown,
  allowLocalhostHttp = false,
): redirectUrl is string {
  if (
    !isSafeOAuthRedirectUrl(redirectUrl, allowLocalhostHttp) ||
    !isSafeOAuthRedirectUrl(registeredRedirectUri, allowLocalhostHttp)
  ) {
    return false;
  }

  try {
    const actual = new URL(redirectUrl);
    const registered = new URL(registeredRedirectUri);

    if (
      actual.origin !== registered.origin ||
      actual.pathname !== registered.pathname ||
      actual.hash.length !== 0 ||
      registered.search.length !== 0 ||
      registered.hash.length !== 0
    ) {
      return false;
    }

    // A consent redirect must carry exactly one OAuth result: either a
    // non-empty authorization code or a non-empty error. Duplicate query
    // keys are ambiguous and can be interpreted differently by clients.
    const seen = new Set<string>();
    for (const [key, value] of actual.searchParams) {
      if (!key || seen.has(key) || value.length > 2048) return false;
      seen.add(key);
    }

    const code = actual.searchParams.get("code");
    const error = actual.searchParams.get("error");
    if ((code === null) === (error === null)) return false;
    if (code !== null && !code.trim()) return false;
    if (error !== null && (!error.trim() || error.length > 128)) return false;
    if (
      actual.searchParams.has("error_description") && error === null
    ) {
      return false;
    }
    if (actual.searchParams.has("error_uri") && error === null) return false;

    const state = actual.searchParams.get("state");
    if (state !== null && !state.trim()) return false;

    return true;
  } catch {
    return false;
  }
}

export async function revokeOAuthGrantWithAccessToken(
  accessToken: string,
  clientId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  // These public values are intentionally read through direct env access so
  // Next.js inlines them into the browser bundle. Never use the service role.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    "";

  if (!publishableKey.trim() || !accessToken.trim()) {
    throw new Error("OAuth revocation credentials are unavailable.");
  }
  if (!clientId.trim() || clientId.length > 255) {
    throw new Error("OAuth client identifier is invalid.");
  }

  let projectUrl: URL;
  try {
    projectUrl = new URL(supabaseUrl);
  } catch {
    throw new Error("Supabase project URL is invalid.");
  }

  const isLocalDevelopment = projectUrl.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]", "::1"].includes(projectUrl.hostname);
  if (
    (projectUrl.protocol !== "https:" && !isLocalDevelopment) ||
    projectUrl.username ||
    projectUrl.password
  ) {
    throw new Error("Supabase project URL must use HTTPS.");
  }

  const endpoint = new URL("/auth/v1/user/oauth/grants", projectUrl.origin);
  endpoint.searchParams.set("client_id", clientId);

  const response = await fetchImpl(endpoint.toString(), {
    method: "DELETE",
    headers: {
      apikey: publishableKey,
      Authorization: "Bearer " + accessToken,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Supabase could not revoke the selected OAuth grant.");
  }
}
