# MCP and OAuth verification

Status: **not proven end to end.** Nothing was enabled or changed.

## What is confirmed

| Item | Value | How |
| --- | --- | --- |
| Edge Function | `mcp`, ACTIVE, version 17 | external audit, not re-read here |
| `verify_jwt` | false | external audit |
| Deployed source vs `main` | 5/5 files exact match | external audit |
| OAuth clients | 1, confidential, `client_secret_basic` | external audit + live row |
| Redirect URI | `https://chatgpt.com/connector/oauth/6jEESmnicvLs` | external audit |
| Resource-client rows | 1 | live: `citiviser_mcp_oauth_resource_clients` = 1 |
| Resource-client row enabled | **0** | external audit |
| OAuth consents | 0 | external audit |
| Access-token hook function | installed, `SECURITY INVOKER`, empty search path | external audit |
| App-side claim checks | issuer, audience, client allowlist | source |

## What is not confirmed

1. Whether the Custom Access Token Hook is **enabled** in the Auth dashboard.
2. Whether `MCP_ALLOWED_OAUTH_CLIENT_IDS` holds the registered client id.
3. Whether `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` is set (it should stay
   off).
4. Whether an authorization-code exchange, refresh, consent and revocation
   complete against a real client.
5. Whether a privileged tool call is authorized for the right owner.

Items 1–3 are dashboard or secret values. The connected tools cannot read them,
and reading them is not required to state that they are unverified.

## Why `verify_jwt: false` is not a defect by itself

The function validates the token itself: signature via JWKS, project issuer,
MCP resource audience, and an OAuth client id from an allowlist. A gateway check
would be a second layer, but flipping it on without matching the function's
audience rules can break the connector. It is left as is.

## The gate that matters

The allowlist row is disabled and there is no consent record. Until an operator
enables the row and completes a consent, the MCP path is closed by
configuration. That is the safe default and it was not opened.

## Acceptance test to run when the connector is available

1. Discovery document returns the project-scoped issuer and resource.
2. Authorization request with the registered redirect URI.
3. Consent accepted by a synthetic test user.
4. Callback returns a code; the code is exchanged once.
5. The access token carries the MCP resource audience, not only `authenticated`.
6. A read-only tool lists venues.
7. A wrong-audience token is rejected.
8. A token from a non-allowlisted client is rejected.
9. Refresh returns a usable token; the old one is not reused.
10. Revocation stops further calls.

Do not record a pass for any step that was not executed.
