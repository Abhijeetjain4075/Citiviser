type ConsentPageConfig = {
  projectUrl: string;
  apiKey: string;
  approvalEnabled: boolean;
  authorizationId: string | null;
};

function jsonForInlineScript(value: string): string {
  return JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");
}

function isSupabaseProjectOrigin(value: string): URL | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !/^[a-z0-9-]+[.]supabase[.]co$/.test(url.hostname) ||
      url.pathname !== "/" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function createConsentPageResponse(
  config: ConsentPageConfig,
): Response {
  const project = isSupabaseProjectOrigin(config.projectUrl);
  if (!project) {
    return new Response("Consent service is not configured.", {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const nonce = crypto.randomUUID().replaceAll("-", "");
  const approvalEnabled = config.approvalEnabled;
  const apiKey = approvalEnabled && config.apiKey.length > 0
    ? config.apiKey
    : "";
  const authorizationId = config.authorizationId ?? "";

  const script = `
(() => {
  "use strict";

  const config = {
    projectUrl: ${jsonForInlineScript(project.origin)},
    apiKey: ${jsonForInlineScript(apiKey)},
    approvalEnabled: ${approvalEnabled ? "true" : "false"},
    authorizationId: ${jsonForInlineScript(authorizationId)},
  };

  const status = document.getElementById("status");
  const loginPanel = document.getElementById("login-panel");
  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const detailsPanel = document.getElementById("details-panel");
  const clientName = document.getElementById("client-name");
  const redirectUri = document.getElementById("redirect-uri");
  const scopeList = document.getElementById("scope-list");
  const rawScope = document.getElementById("raw-scope");
  const approveButton = document.getElementById("approve");
  const denyButton = document.getElementById("deny");
  const decisionError = document.getElementById("decision-error");
  const loginButton = document.getElementById("login-button");
  const logoutButton = document.getElementById("logout");

  let accessToken = "";
  let currentUserId = "";
  let authorizationDetails = null;
  let busy = false;

  const scopeDescriptions = {
    openid: "Identify your signed-in Citiviser account for this connection.",
    offline_access: "Allow the connection to renew its access token.",
    email: "Share your verified email address with the requesting application.",
    profile: "Share basic profile information with the requesting application.",
  };
  const supportedScopes = new Set(["openid", "offline_access", "email", "profile"]);

  function setStatus(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
    status.hidden = !message;
  }

  function setBusy(value) {
    busy = value;
    loginButton.disabled = value;
    approveButton.disabled = value || !approveButton.dataset.allowed;
    denyButton.disabled = value || !authorizationDetails;
    logoutButton.disabled = value || !accessToken;
    loginButton.textContent = value ? "Please wait…" : "Sign in securely";
  }

  function safeText(value, max = 240) {
    if (typeof value !== "string") return "";
    return Array.from(value)
      .filter((character) => {
        const point = character.codePointAt(0) || 0;
        return !(point <= 31 || (point >= 127 && point <= 159) ||
          (point >= 0x202a && point <= 0x202e) ||
          (point >= 0x2066 && point <= 0x2069));
      })
      .join("")
      .trim()
      .slice(0, max);
  }

  function parseScopes(value) {
    if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
      return null;
    }
    const values = value.trim().split(/\\s+/).filter(Boolean);
    if (
      values.length === 0 || values.length > 32 ||
      values.some((scope) => !/^[A-Za-z0-9:_-]{1,128}$/.test(scope))
    ) return null;
    return [...new Set(values)];
  }

  function safeRegisteredRedirect(value) {
    if (typeof value !== "string" || value.length < 8 || value.length > 4096) {
      return null;
    }
    try {
      const url = new URL(value);
      if (
        url.protocol !== "https:" || !url.hostname ||
        url.username || url.password || url.search || url.hash
      ) return null;
      return url;
    } catch {
      return null;
    }
  }

  function isOAuthRedirectForRegisteredUri(value, registeredValue, decision) {
    const registered = safeRegisteredRedirect(registeredValue);
    if (typeof value !== "string" || value.length > 4096 || !registered) {
      return false;
    }
    try {
      const actual = new URL(value);
      if (
        actual.protocol !== "https:" || !actual.hostname ||
        actual.username || actual.password || actual.hash ||
        actual.origin !== registered.origin ||
        actual.pathname !== registered.pathname
      ) return false;
      return decision === "approve"
        ? actual.searchParams.has("code") && !actual.searchParams.has("error")
        : actual.searchParams.get("error") === "access_denied";
    } catch {
      return false;
    }
  }

  async function authRequest(path, options = {}) {
    const response = await fetch(config.projectUrl + path, {
      ...options,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        Accept: "application/json",
        apikey: config.apiKey,
        ...(accessToken ? { Authorization: "Bearer " + accessToken } : {}),
        ...(options.headers || {}),
      },
    });
    let payload = null;
    try { payload = await response.json(); } catch { /* handled below */ }
    if (!response.ok || !payload || typeof payload !== "object") {
      throw new Error("The authentication service could not complete this request.");
    }
    return payload;
  }

  async function verifyCurrentUser(expectedId = "") {
    const user = await authRequest("/auth/v1/user");
    if (
      !user || typeof user.id !== "string" ||
      (expectedId && user.id !== expectedId)
    ) {
      throw new Error("Your signed-in account changed. Sign in again before continuing.");
    }
    return user;
  }

  function showLogin(message = "Sign in with the Citiviser account you intend to connect.") {
    loginPanel.hidden = false;
    detailsPanel.hidden = true;
    setStatus(message);
    passwordInput.value = "";
    passwordInput.focus();
  }

  function renderDetails(details) {
    const scopes = parseScopes(details.scope);
    const scopeAllowed = scopes !== null &&
      scopes.includes("openid") &&
      scopes.includes("offline_access") &&
      scopes.every((scope) => supportedScopes.has(scope));
    const redirect = safeRegisteredRedirect(details.redirect_uri);
    const userId = details.user && typeof details.user.id === "string"
      ? details.user.id
      : "";

    if (!userId || userId !== currentUserId) {
      throw new Error("This authorization request belongs to a different Citiviser account.");
    }

    authorizationDetails = details;
    clientName.textContent = safeText(details.client && details.client.name, 120) ||
      "Unknown application";
    redirectUri.textContent = redirect ? redirect.href : "Unsafe callback — approval blocked";
    rawScope.textContent = typeof details.scope === "string"
      ? safeText(details.scope, 2048)
      : "[Invalid scope request]";
    scopeList.replaceChildren();

    if (scopes) {
      for (const scope of scopes) {
        const item = document.createElement("li");
        const name = document.createElement("strong");
        const description = document.createElement("span");
        name.textContent = scope;
        description.textContent = scopeDescriptions[scope] ||
          "Unsupported permission. Approval is blocked.";
        item.append(name, description);
        scopeList.append(item);
      }
    }

    const allowed = Boolean(scopeAllowed && redirect);
    approveButton.dataset.allowed = allowed ? "true" : "";
    approveButton.disabled = !allowed;
    denyButton.disabled = false;
    detailsPanel.hidden = false;
    loginPanel.hidden = true;

    if (!allowed) {
      setStatus("This request includes unsupported permissions or an unsafe callback. Approval is disabled; you may deny it.", "warning");
    } else {
      setStatus("Review the requesting application and every permission before deciding.", "info");
    }
  }

  async function loadAuthorizationDetails() {
    if (!config.authorizationId || config.authorizationId.length > 128) {
      throw new Error("The authorization request is missing or invalid.");
    }
    const details = await authRequest(
      "/auth/v1/oauth/authorizations/" + encodeURIComponent(config.authorizationId),
    );
    if (details && !("authorization_id" in details)) {
      const redirect = details.redirect_url;
      if (typeof redirect !== "string" || redirect.length > 4096) {
        throw new Error("The authorization server returned an invalid redirect.");
      }
      const url = new URL(redirect);
      if (
        url.protocol !== "https:" || url.username || url.password ||
        !url.hostname || url.hash
      ) {
        throw new Error("The authorization server returned an unsafe redirect.");
      }
      setStatus("This application connection was already authorized. Returning to the requesting application…");
      window.location.replace(url.href);
      return;
    }
    if (
      !details || details.authorization_id !== config.authorizationId ||
      typeof details.scope !== "string" ||
      typeof details.redirect_uri !== "string"
    ) {
      throw new Error("This authorization request is invalid, expired, or unavailable.");
    }
    renderDetails(details);
  }

  async function signIn(event) {
    event.preventDefault();
    if (busy || !config.approvalEnabled) return;
    const email = safeText(emailInput.value, 254).toLowerCase();
    const password = passwordInput.value;
    if (!email || !email.includes("@") || !password || password.length > 1024) {
      setStatus("Enter a valid email address and password.", "warning");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch(
        config.projectUrl + "/auth/v1/token?grant_type=password",
        {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(10000),
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            apikey: config.apiKey,
          },
          body: JSON.stringify({ email, password }),
        },
      );
      let payload = null;
      try { payload = await response.json(); } catch { /* handled below */ }
      passwordInput.value = "";
      if (
        !response.ok || !payload ||
        typeof payload.access_token !== "string" ||
        !payload.user || typeof payload.user.id !== "string"
      ) {
        throw new Error("Sign-in failed. Check the Citiviser account details and try again.");
      }
      accessToken = payload.access_token;
      currentUserId = payload.user.id;
      await verifyCurrentUser(currentUserId);
      await loadAuthorizationDetails();
      logoutButton.disabled = false;
    } catch (error) {
      accessToken = "";
      currentUserId = "";
      authorizationDetails = null;
      showLogin(error instanceof Error ? error.message : "Sign-in could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(action) {
    if (
      busy || !accessToken || !authorizationDetails ||
      !config.authorizationId || !["approve", "deny"].includes(action)
    ) return;
    if (action === "approve" && approveButton.dataset.allowed !== "true") {
      setStatus("Approval is blocked because the requested permissions or callback are not allowed.", "warning");
      return;
    }

    setBusy(true);
    decisionError.hidden = true;
    try {
      await verifyCurrentUser(currentUserId);
      const result = await authRequest(
        "/auth/v1/oauth/authorizations/" +
          encodeURIComponent(config.authorizationId) + "/consent",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
      );
      if (
        typeof result.redirect_url !== "string" ||
        !isOAuthRedirectForRegisteredUri(
          result.redirect_url,
          authorizationDetails.redirect_uri,
          action,
        )
      ) {
        throw new Error("The authorization server returned a callback that does not match the registered destination. Navigation was stopped.");
      }
      await verifyCurrentUser(currentUserId);
      setStatus(action === "approve"
        ? "Connection approved. Returning to the requesting application…"
        : "Connection denied. Returning to the requesting application…");
      window.location.assign(result.redirect_url);
    } catch (error) {
      decisionError.textContent = error instanceof Error
        ? error.message
        : "The decision could not be completed.";
      decisionError.hidden = false;
    } finally {
      setBusy(false);
    }
  }

  loginForm.addEventListener("submit", signIn);
  approveButton.addEventListener("click", () => decide("approve"));
  denyButton.addEventListener("click", () => decide("deny"));
  logoutButton.addEventListener("click", () => {
    accessToken = "";
    currentUserId = "";
    authorizationDetails = null;
    detailsPanel.hidden = true;
    logoutButton.disabled = true;
    showLogin("You have signed out. No further consent decision can be made.");
  });

  if (!config.approvalEnabled) {
    loginPanel.hidden = true;
    detailsPanel.hidden = true;
    setStatus("OAuth connections are paused. This page will not fetch authorization details or approve any application until an operator enables approvals.", "warning");
  } else if (!config.apiKey) {
    setStatus("The Citiviser authentication client is not configured. No consent request was fetched.", "error");
  } else if (
    !config.authorizationId || config.authorizationId.length > 128
  ) {
    loginPanel.hidden = true;
    setStatus("The authorization request is missing or invalid. No access has been approved.", "error");
  } else {
    showLogin();
  }
})();
`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Citiviser · Secure connection</title>
<style>
:root{color-scheme:light;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f5f7fb;color:#14243a}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px}
main{width:min(100%,620px);background:#fff;border:1px solid #dbe3ee;border-radius:24px;padding:clamp(24px,5vw,42px);box-shadow:0 18px 55px rgba(20,36,58,.08)}
.brand{font-size:13px;font-weight:800;letter-spacing:.13em;text-transform:uppercase;color:#0a4d92}
h1{font-size:clamp(25px,5vw,34px);line-height:1.15;margin:12px 0;color:#14243a}
p{line-height:1.65;color:#53657a}.status{padding:14px 16px;border-radius:12px;background:#eef4fb;border:1px solid #d8e5f4;color:#294a6c;margin:18px 0}
.status[data-kind=warning]{background:#fff8e8;border-color:#f1dfb2;color:#76520c}.status[data-kind=error]{background:#fff0ef;border-color:#f0ceca;color:#8b2e28}
label{display:block;font-size:13px;font-weight:700;margin:16px 0 7px;color:#263c55}
input{width:100%;padding:13px 14px;border:1px solid #cbd5e1;border-radius:10px;font:inherit}
button{border:0;border-radius:10px;padding:13px 18px;font:inherit;font-weight:750;cursor:pointer}
button:disabled{opacity:.45;cursor:not-allowed}
.primary{background:#0a4d92;color:white}.secondary{background:#edf2f8;color:#203b58}
.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}
dl{display:grid;grid-template-columns:125px 1fr;gap:10px;margin:20px 0}
dt{font-size:13px;font-weight:750;color:#607087}dd{margin:0;overflow-wrap:anywhere;color:#233b57}
ul{padding-left:20px}li{margin:12px 0}li strong,li span{display:block}li span{font-size:13px;color:#63748a;margin-top:3px}
.notice{font-size:13px;background:#f7f9fc;border:1px solid #e2e8f0;padding:14px;border-radius:12px}
.small{font-size:12px;color:#718096;margin-top:24px}
[hidden]{display:none!important}
@media(max-width:520px){main{padding:22px}dl{grid-template-columns:1fr;gap:4px}dd{margin-bottom:10px}.actions button{flex:1}}
</style>
</head>
<body>
<main>
  <div class="brand">Citiviser</div>
  <h1>Secure application connection</h1>
  <p>Review the requesting application and its permissions. Signing in alone does not approve access.</p>
  <div id="status" class="status" role="status" aria-live="polite" hidden></div>
  <section id="login-panel" hidden>
    <h2>Sign in to Citiviser</h2>
    <p>Use the Citiviser account that owns this authorization request. This page does not create accounts.</p>
    <form id="login-form">
      <label for="email">Email address</label>
      <input id="email" name="email" type="email" autocomplete="username" maxlength="254" required>
      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" maxlength="1024" required>
      <div class="actions"><button id="login-button" class="primary" type="submit">Sign in securely</button></div>
    </form>
  </section>
  <section id="details-panel" hidden>
    <h2>Review this request</h2>
    <dl>
      <dt>Application</dt><dd id="client-name"></dd>
      <dt>Callback</dt><dd id="redirect-uri"></dd>
    </dl>
    <h3>Requested permissions</h3>
    <ul id="scope-list"></ul>
    <p class="notice">Citiviser enforces account roles and record ownership on every tool call. These identity permissions do not independently grant access to business records.</p>
    <p class="small">Raw scope request: <span id="raw-scope"></span></p>
    <p id="decision-error" class="status" role="alert" hidden></p>
    <div class="actions">
      <button id="deny" class="secondary" type="button" disabled>Deny access</button>
      <button id="approve" class="primary" type="button" disabled>Approve connection</button>
      <button id="logout" class="secondary" type="button" disabled>Sign out</button>
    </div>
  </section>
  <p class="small">Never approve an application you do not recognize. You can review and revoke connected applications from your Citiviser account.</p>
</main>
<script nonce="${nonce}">${script}</script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Content-Security-Policy": [
        "default-src 'none'",
        `script-src 'nonce-${nonce}'`,
        "style-src 'unsafe-inline'",
        `connect-src ${project.origin}`,
        "form-action 'self'",
        "base-uri 'none'",
        "object-src 'none'",
        "frame-ancestors 'none'",
      ].join("; "),
      "Content-Type": "text/html; charset=utf-8",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "no-referrer",
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}

export function handleConsentRequest(
  request: Request,
  env: Record<string, string | undefined>,
): Response {
  if (request.method !== "GET") {
    return new Response("Method not allowed.", {
      status: 405,
      headers: {
        "Allow": "GET",
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const requestUrl = new URL(request.url);
  // Supabase Edge Functions receive the deployed function path, while local
  // direct invocation may use /. Accept only these two exact paths.
  if (
    requestUrl.pathname !== "/" &&
    requestUrl.pathname !== "/functions/v1/oauth-consent"
  ) {
    return new Response("Not found.", {
      status: 404,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const projectUrl = env.SUPABASE_URL ?? "";
  const apiKey = env.SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? "";
  const approvalEnabled = env.CITIVISER_MCP_OAUTH_APPROVALS_ENABLED === "true";
  const authorizationId = requestUrl.searchParams.get("authorization_id");

  return createConsentPageResponse({
    projectUrl,
    apiKey,
    approvalEnabled,
    authorizationId,
  });
}

if (import.meta.main) {
  Deno.serve((request) =>
    handleConsentRequest(request, {
      SUPABASE_URL: Deno.env.get("SUPABASE_URL"),
      SUPABASE_ANON_KEY: Deno.env.get("SUPABASE_ANON_KEY"),
      SUPABASE_PUBLISHABLE_KEY: Deno.env.get("SUPABASE_PUBLISHABLE_KEY"),
      CITIVISER_MCP_OAUTH_APPROVALS_ENABLED: Deno.env.get(
        "CITIVISER_MCP_OAUTH_APPROVALS_ENABLED",
      ),
    })
  );
}
