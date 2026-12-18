export type OAuthUserInfo = {
  sub: string;
  email: string | null;
  emailVerified: boolean;
};

export type OAuthUserInfoResult =
  | { ok: true; userInfo: OAuthUserInfo }
  | { ok: false; kind: "unauthorized" | "unavailable" };

type OAuthUserInfoFetcher = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLoopbackHostname(hostname: string): boolean {
  return hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]";
}

/**
 * Fetch the authenticated user's OIDC claims through Supabase's OAuth
 * UserInfo endpoint. OAuth-client access tokens must use /oauth/userinfo;
 * the ordinary /user endpoint only retains OAuth-token compatibility
 * temporarily in current Supabase Auth releases.
 */
export async function fetchOAuthUserInfo(args: {
  issuer: string;
  apiKey: string;
  accessToken: string;
  expectedSub: string;
  fetcher?: OAuthUserInfoFetcher;
  timeoutMs?: number;
}): Promise<OAuthUserInfoResult> {
  const {
    issuer,
    apiKey,
    accessToken,
    expectedSub,
    fetcher = fetch,
    timeoutMs = 8_000,
  } = args;

  if (
    !issuer || !apiKey || !accessToken || !expectedSub ||
    accessToken.length > 8_192 || expectedSub.length > 128
  ) {
    return { ok: false, kind: "unavailable" };
  }

  let endpoint: URL;
  try {
    const issuerUrl = new URL(issuer);
    const issuerPath = issuerUrl.pathname.replace(/\/+$/, "");
    const isLoopback = isLoopbackHostname(issuerUrl.hostname);
    const isSupabaseManaged = /^[a-z0-9-]+[.]supabase[.]co$/.test(
      issuerUrl.hostname,
    );

    if (
      (!isLoopback && !isSupabaseManaged) ||
      (issuerUrl.protocol !== "https:" &&
        !(isLoopback && issuerUrl.protocol === "http:")) ||
      issuerPath !== "/auth/v1" ||
      issuerUrl.search.length > 0 ||
      issuerUrl.hash.length > 0 ||
      issuerUrl.username.length > 0 ||
      issuerUrl.password.length > 0 ||
      (isSupabaseManaged && issuerUrl.port.length > 0)
    ) {
      return { ok: false, kind: "unavailable" };
    }

    endpoint = new URL("/auth/v1/oauth/userinfo", issuerUrl.origin);
  } catch {
    return { ok: false, kind: "unavailable" };
  }

  const safeTimeoutMs = Number.isInteger(timeoutMs) &&
      timeoutMs > 0 && timeoutMs <= 15_000
    ? timeoutMs
    : 8_000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), safeTimeoutMs);

  try {
    const response = await fetcher(endpoint, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: apiKey,
      },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });

    if (response.status === 401 || response.status === 403) {
      return { ok: false, kind: "unauthorized" };
    }
    if (!response.ok) return { ok: false, kind: "unavailable" };

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      return { ok: false, kind: "unavailable" };
    }

    if (
      !isRecord(payload) ||
      typeof payload.sub !== "string" ||
      payload.sub !== expectedSub ||
      (payload.email !== undefined && typeof payload.email !== "string") ||
      (payload.email_verified !== undefined &&
        typeof payload.email_verified !== "boolean")
    ) {
      return { ok: false, kind: "unauthorized" };
    }

    const email = typeof payload.email === "string"
      ? payload.email.trim()
      : "";
    if (email.length > 254) return { ok: false, kind: "unauthorized" };

    return {
      ok: true,
      userInfo: {
        sub: payload.sub,
        email: email || null,
        emailVerified: payload.email_verified === true && email.length > 0,
      },
    };
  } catch {
    return { ok: false, kind: "unavailable" };
  } finally {
    clearTimeout(timeout);
  }
}
