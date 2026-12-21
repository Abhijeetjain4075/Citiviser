# Environment configuration

Names and purposes only. **No values are recorded here.**

## Application (Vercel / local)

| Name | Purpose | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL; also the expected JWT issuer base | `<url>/auth/v1` is the issuer |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser client | public |
| `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` | Server client | never in a client bundle |
| `DATABASE_URL` | Owner PostgreSQL connection | production only; not for preview |
| `NEXT_PUBLIC_BASE_URL` | Canonical origin used by the auth callback | prevents host-header redirects |
| `ADMIN_EMAIL` | Bootstrap admin address | **requires a confirmed email** |
| `CRON_SECRET` | Cron route auth | not printed |
| `RESEND_API_KEY` | Transactional email | presence not verified |
| `SENTRY_DSN` | Error reporting | presence not verified |
| `CLOUDINARY_*` | Media | separate from database backup |

## Edge Function `mcp`

| Name | Purpose |
| --- | --- |
| `SUPABASE_URL` | project URL; used to derive issuer/resource |
| `SUPABASE_SERVICE_ROLE_KEY` | server access inside the function |
| `MCP_ALLOWED_OAUTH_CLIENT_IDS` | comma-separated allowlist |
| `MCP_ALLOW_GENERIC_AUTHENTICATED_AUDIENCE` | must stay off unless a decision is recorded |
| `MCP_RESOURCE_URI` (if used) | expected audience |

## Auth dashboard (not readable by the tools used here)

| Setting | Needed value | Verified? |
| --- | --- | --- |
| Custom access token hook | `public.citiviser_mcp_access_token_hook` | **no** |
| Leaked-password protection | on (Pro+) | no; unavailable on Free |
| MFA policy | decision required | no |

## Rules

1. A value that a Convex function or server route reads belongs in the provider
   settings, not in code.
2. Preview deployments must not receive the production `DATABASE_URL`.
3. Rotate by creating the new value first, deploying, then removing the old.
4. Never paste a value into a commit, a test fixture, a log or a chat message.

## Local test environment used in this programme

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | disposable PostgreSQL 16/17 database |
| `IDENTITY_DB_TESTS=1` | opts into the identity integration suite |
| `E2E_AUTH_STUB=1`, `E2E_AUTH_STUB_KEYS` | local Auth stub and its JWKS |
| `PLAYWRIGHT_BASE_URL` | local application origin |

All values were synthetic.
