# Security model

## Trust boundaries

| Boundary | Trusted? | Evidence |
| --- | --- | --- |
| Supabase access token | Only after signature, `iss`, `aud`, `exp` checks | `lib/supabase/claims.ts`, `lib/supabase/claims.test.ts` |
| Auth user record (`getUser`) | Yes, for email and verification | `lib/auth.ts`, `proxy.ts` |
| `app_metadata.role` | Yes (server-written by Auth) | `resolveRoles()` |
| Bootstrap email | Yes **only** with a confirmed email | `resolveRoles()` |
| `user_metadata` | No | never read for authorization |
| Client-supplied UID/email/role | No | never read; `sub` comes from verified claims |
| `public.users` flags | Mirrored output, not authority | `requireAdmin()` uses the caller |
| `getSession()` | No | removed |

## Authorization contract

`lib/authPolicy.ts` is the single rule:

```
admin = app_metadata.role === "admin"
        OR (Auth email confirmed AND email is ADMIN_EMAIL)
host  = admin OR app_metadata.role === "host"
else    customer
```

Three call sites use it: `lib/auth.ts`, `lib/supabase/mirror.ts`, `proxy.ts`.
Before this change the mirror omitted the verification term (F-03).

## Database posture (live, verified)

| Control | Result |
| --- | --- |
| Public tables | 15 |
| RLS enabled | 15 / 15 |
| FORCE RLS | 0 / 15 |
| Grants to `anon` on public tables | 0 |
| Grants to `authenticated` on public tables | 0 |
| Restrictive `citiviser_deny_direct_data_api` policies | present on `users`, `venues`, `leads` (checked) |
| Foreign keys validated | 18 / 18 (earlier audit; 18 confirmed) |
| Invalid indexes | 0 |

Because browser roles hold no table grants, the Data API surface is closed.
Business reads and writes go through server code using the owner connection.

`FORCE RLS` is off, so the owner and `BYPASSRLS` roles bypass policies. That is
expected for server operations and is why `DATABASE_URL` and the service-role
key must never reach a client.

## MCP

- `verify_jwt: false` on the Edge Function is deliberate; the function performs
  its own issuer, audience and client-allowlist checks.
- The 11 business RPCs are `SECURITY INVOKER`, empty `search_path`, granted to
  `service_role` only.
- The access-token hook is `SECURITY INVOKER`, empty `search_path`, granted to
  `supabase_auth_admin`.

## Known weaknesses

| Item | State |
| --- | --- |
| Leaked-password protection | Disabled; Free plan does not include it. Advisory only, not fixed. |
| Supabase MFA factors | 0 registered. Google-account MFA state is unknown to Supabase. |
| Unused-index advisories | 18; not acted on (tables nearly empty). |
| `main` branch protection | Not configured / not readable. Proposed, not applied. |
| Backup | Not proven. See `docs/operations/BACKUP_AND_RESTORE.md`. |

## Secret handling in this programme

No secret, password, token or service key was read, printed or written. The
database access used is a read-only SQL role. The identity crosswalk, if built,
stays outside this repository.
