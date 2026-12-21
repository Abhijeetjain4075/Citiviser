// tests/e2e/support/authSession.ts — mint a session the app will actually verify.
//
// The cookie format is @supabase/ssr's: the storage key is
// `sb-<first hostname label>-auth-token`, the value is `base64-` followed by the
// base64url-encoded session JSON, and values over 3180 encoded characters are
// chunked as `<key>.0`, `<key>.1`, ... (chunker.js). Tokens are RS256 and carry
// the `kid` the stub publishes in its JWKS.

import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";

export interface StubKeys {
  kid: string;
  jwk: Record<string, unknown>;
  privateKeyPem: string;
}

export interface SessionSubject {
  sub: string;
  email: string;
  emailVerified?: boolean;
  role?: "customer" | "host" | "admin";
  name?: string;
}

/** Claim-level overrides used to model hostile or stale tokens. */
export interface TokenOverrides {
  iss?: string;
  aud?: string;
  /** Omit or blank the `sub` claim to model a verified token with no subject. */
  sub?: string;
  /** Authoritative Auth record email; differs from `email` after a change. */
  userEmail?: string;
}

const MAX_CHUNK_SIZE = 3180;

export function loadStubKeys(path: string): StubKeys {
  return JSON.parse(readFileSync(path, "utf8")) as StubKeys;
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/** Sign an access token identical in shape to a Supabase asymmetric JWT. */
export function signAccessToken(
  keys: StubKeys,
  subject: SessionSubject,
  ttlSeconds = 3600,
  overrides: TokenOverrides = {},
): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: keys.kid };
  const payload = {
    iss: overrides.iss ?? "citiviser-e2e",
    sub: overrides.sub ?? subject.sub,
    aud: overrides.aud ?? "authenticated",
    role: "authenticated",
    email: subject.email,
    ...(overrides.userEmail ? { stub_user_email: overrides.userEmail } : {}),
    email_verified: subject.emailVerified ?? true,
    app_metadata: { provider: "email", role: subject.role ?? "customer" },
    user_metadata: { name: subject.name ?? "E2E User", full_name: subject.name ?? "E2E User" },
    iat: now,
    exp: now + ttlSeconds,
  };

  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = signer.sign(keys.privateKeyPem);
  return `${signingInput}.${b64url(signature)}`;
}

/** Storage key the SDK derives from the configured Supabase URL. */
export function storageKeyFor(supabaseUrl: string): string {
  const host = new URL(supabaseUrl).hostname.split(".")[0];
  return `sb-${host}-auth-token`;
}

/** Cookie(s) carrying a session for `accessToken`, in the SDK's exact format. */
export function sessionCookies(
  supabaseUrl: string,
  appUrl: string,
  accessToken: string,
  subject: SessionSubject,
  ttlSeconds = 3600,
): { name: string; value: string; url: string }[] {
  const key = storageKeyFor(supabaseUrl);
  const now = Math.floor(Date.now() / 1000);
  const session = {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: ttlSeconds,
    expires_at: now + ttlSeconds,
    refresh_token: `e2e-refresh-${subject.sub}`,
    user: {
      id: subject.sub,
      aud: "authenticated",
      role: "authenticated",
      email: subject.email,
      // Mirror the Auth contract: an unverified subject has no confirmation
      // timestamp in the cached session either. A fixture that always set one
      // made the client believe an unverified email was confirmed.
      email_confirmed_at:
        subject.emailVerified === false ? null : new Date(0).toISOString(),
      app_metadata: { provider: "email", role: subject.role ?? "customer" },
      user_metadata: { name: subject.name ?? "E2E User" },
      created_at: new Date(0).toISOString(),
    },
  };

  const encoded = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  if (encodeURIComponent(encoded).length <= MAX_CHUNK_SIZE) {
    return [{ name: key, value: encoded, url: appUrl }];
  }

  const chunks: { name: string; value: string; url: string }[] = [];
  let remaining = encodeURIComponent(encoded);
  let index = 0;
  while (remaining.length > 0) {
    let head = remaining.slice(0, MAX_CHUNK_SIZE);
    const escape = head.lastIndexOf("%");
    if (escape > MAX_CHUNK_SIZE - 3) head = head.slice(0, escape);
    chunks.push({ name: `${key}.${index}`, value: decodeURIComponent(head), url: appUrl });
    remaining = remaining.slice(head.length);
    index += 1;
  }
  return chunks;
}
