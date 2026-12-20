// test/support/supabase-auth-stub.mjs — a local Supabase-Auth-compatible surface.
//
// WHY: the application verifies identity with @supabase/ssr `getClaims()`, which
// fetches the project's JWKS and verifies the JWT signature with WebCrypto. That
// verification path (proxy -> getClaims -> requireAuth -> public.users mirror)
// cannot be exercised against a mocked module without losing the thing worth
// testing. This stub serves the two endpoints the SDK actually calls, signed with
// a key it generates at startup, so the real code path runs end to end.
//
// It is NOT an authentication system: it never issues tokens over HTTP, it only
// publishes a JWKS and echoes a user for a token. Tests mint tokens themselves
// with the private key this process writes to disk (mode 0600, outside the repo).
//
// Usage:
//   node test/support/supabase-auth-stub.mjs
// Env:
//   AUTH_STUB_PORT  default 54321
//   AUTH_STUB_KEYS  default /tmp/citiviser-auth-stub-keys.json

import { createServer } from "node:http";
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";

const port = Number(process.env.AUTH_STUB_PORT ?? 54321);
const keysPath = process.env.AUTH_STUB_KEYS ?? "/tmp/citiviser-auth-stub-keys.json";
const kid = "citiviser-e2e-1";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid, alg: "RS256", use: "sig" };

writeFileSync(
  keysPath,
  JSON.stringify({
    kid,
    jwk,
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }),
  }),
  { mode: 0o600 },
);

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
    "cache-control": "no-store",
  });
  res.end(payload);
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);

  if (url.pathname === "/auth/v1/.well-known/jwks.json") {
    return json(res, 200, { keys: [jwk] });
  }

  if (url.pathname === "/health") {
    return json(res, 200, { ok: true });
  }

  if (url.pathname === "/auth/v1/user") {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    const encoded = token.split(".")[1];
    if (!encoded) return json(res, 401, { message: "missing bearer token" });
    try {
      const claims = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
      return json(res, 200, {
        id: claims.sub,
        aud: claims.aud ?? "authenticated",
        role: claims.role ?? "authenticated",
        // A test can model an email change after a token was issued: the token
        // keeps its old `email`, while the authoritative Auth record returns
        // `stub_user_email`. Production reads the Auth record, not the token.
        email: claims.stub_user_email ?? claims.email ?? null,
        email_confirmed_at: claims.email_verified ? new Date(0).toISOString() : null,
        app_metadata: claims.app_metadata ?? {},
        user_metadata: claims.user_metadata ?? {},
        created_at: new Date(0).toISOString(),
      });
    } catch {
      return json(res, 401, { message: "invalid token" });
    }
  }

  // The SDK only falls back to these when a stored session must be refreshed.
  // Tests mint long-lived tokens, so a refresh here is a test bug worth seeing.
  if (url.pathname.startsWith("/auth/v1/token")) {
    return json(res, 400, { error: "invalid_grant", error_description: "stub does not refresh" });
  }

  return json(res, 404, { message: "not found" });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[auth-stub] listening on http://127.0.0.1:${port} (kid=${kid})`);
  console.log(`[auth-stub] private key written to ${keysPath}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
