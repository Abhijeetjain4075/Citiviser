import { createConsentPageResponse, handleConsentRequest } from "./index.ts";

const validConfig = {
  projectUrl: "https://rbvwlvvnznndtrmlrxeb.supabase.co",
  apiKey: "sb_publishable_staging_key",
  approvalEnabled: false,
  authorizationId: "test-authorization-id",
};

Deno.test(
  "consent page is default-off and does not expose the public API key",
  async () => {
    const response = createConsentPageResponse(validConfig);
    const body = await response.text();

    if (response.status !== 200) {
      throw new Error("expected HTTP 200");
    }
    if (body.includes(validConfig.apiKey)) {
      throw new Error("default-off page must not expose the API key");
    }
    if (!body.includes("OAuth connections are paused")) {
      throw new Error("default-off state must be visible");
    }
    if (!body.includes("will not fetch authorization details")) {
      throw new Error(
        "default-off state must explain that no request is fetched",
      );
    }
    for (
      const id of [
        "status",
        "login-panel",
        "login-form",
        "email",
        "password",
        "details-panel",
        "client-name",
        "redirect-uri",
        "scope-list",
        "raw-scope",
        "approve",
        "deny",
        "decision-error",
        "login-button",
        "logout",
      ]
    ) {
      if (!body.includes(`id="${id}"`)) {
        throw new Error(`consent page is missing required control: ${id}`);
      }
    }
    if (response.headers.get("cache-control") !== "no-store, max-age=0") {
      throw new Error("consent HTML must not be cached");
    }
    if (response.headers.get("referrer-policy") !== "no-referrer") {
      throw new Error("consent page must suppress referrer data");
    }
    if (response.headers.get("x-frame-options") !== "DENY") {
      throw new Error("consent page must refuse framing");
    }
    const csp = response.headers.get("content-security-policy") ?? "";
    const nonce = csp.match(/script-src 'nonce-([a-f0-9]+)'/)?.[1];
    if (!nonce || !body.includes(`<script nonce="${nonce}">`)) {
      throw new Error("CSP nonce must match the only inline script");
    }
    const scriptDirective =
      csp.split(";").find((directive) =>
        directive.trim().startsWith("script-src")
      ) ?? "";
    if (scriptDirective.includes("unsafe-inline")) {
      throw new Error("inline script execution must not be enabled");
    }
  },
);

Deno.test(
  "consent page rejects non-Supabase and insecure project origins",
  async () => {
    const invalidOrigins = [
      "http://rbvwlvvnznndtrmlrxeb.supabase.co",
      "https://attacker.example",
      "https://nested.rbvwlvvnznndtrmlrxeb.supabase.co",
      "https://rbvwlvvnznndtrmlrxeb.supabase.co/auth/v1",
      "https://user:pass@rbvwlvvnznndtrmlrxeb.supabase.co",
    ];
    for (const projectUrl of invalidOrigins) {
      const response = createConsentPageResponse({
        ...validConfig,
        projectUrl,
      });
      if (response.status !== 503) {
        throw new Error(
          `expected invalid origin to fail closed: ${projectUrl}`,
        );
      }
    }
  },
);

Deno.test(
  "authorization identifier is safely encoded in the inline script",
  async () => {
    const hostileId = "</script><img src=x onerror=alert(1)>";
    const response = createConsentPageResponse({
      ...validConfig,
      authorizationId: hostileId,
    });
    const body = await response.text();

    if (body.includes(hostileId)) {
      throw new Error(
        "untrusted authorization ID must not break out of script context",
      );
    }
    if (!body.includes("\\u003c/script\\u003e")) {
      throw new Error(
        "HTML-significant characters must be escaped in inline JSON",
      );
    }
  },
);

Deno.test(
  "consent handler accepts only GET on the function root",
  async () => {
    const env = {
      SUPABASE_URL: validConfig.projectUrl,
      SUPABASE_ANON_KEY: validConfig.apiKey,
      CITIVISER_MCP_OAUTH_APPROVALS_ENABLED: "false",
    };
    const post = handleConsentRequest(
      new Request("https://edge.example/functions/v1/oauth-consent", {
        method: "POST",
      }),
      env,
    );
    const nested = handleConsentRequest(
      new Request("https://edge.example/functions/v1/oauth-consent/extra"),
      env,
    );
    const root = handleConsentRequest(
      new Request(
        "https://edge.example/functions/v1/oauth-consent?authorization_id=abc",
      ),
      env,
    );

    if (post.status !== 405) {
      throw new Error("non-GET requests must be rejected");
    }
    if (nested.status !== 404) {
      throw new Error("nested paths must be rejected");
    }
    if (root.status !== 200) {
      throw new Error("the function root must serve the page");
    }
  },
);

Deno.test(
  "enabled page with missing API key fails closed without showing sign-in",
  async () => {
    const response = createConsentPageResponse({
      ...validConfig,
      apiKey: "",
      approvalEnabled: true,
    });
    const body = await response.text();

    if (!body.includes("The staging authentication client is not configured")) {
      throw new Error("missing key must show a configuration error");
    }
    if (body.includes('const apiKey = "')) {
      throw new Error("missing key must not be injected into the page");
    }
  },
);
