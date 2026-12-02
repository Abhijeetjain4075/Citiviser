# Citiviser — Operations & Quality Gates

Everything here is wired in the repository and was executed locally before being
written down. Where a number is a measurement, it says how it was measured.

## 1. Health & error reporting

| What | Where | Notes |
|---|---|---|
| Liveness | `GET /api/health` | Returns 200 with DB connectivity state; point uptime monitoring here. |
| Unhandled server errors | `instrumentation.ts` → `onRequestError` | Every render/route/action error Next.js catches becomes a Sentry event (request metadata only; no headers or cookies). |
| Explicit captures | `lib/sentry.ts` | Lazy `@sentry/nextjs` init; completely inert when `SENTRY_DSN` is unset. |
| Client errors | `app/error.tsx` → `/api/log-error` | Rate-limited, sanitized, stored in `error_logs`. |

Recommended alert rules (Sentry, configure in the project UI — they are not code):

- Error rate: > 1% of requests over 5 minutes → page on-call.
- New issue in `app/api/**` or `app/actions/**` → notify.
- `PROFILE_SYNC_UNAVAILABLE` occurring at all → page (auth mirror is down).
- `/api/health` non-200 for 2 consecutive minutes → page.

## 2. Quality gates in CI

| Job | What it proves |
|---|---|
| `validate` | `npm audit` gates, unit tests **with coverage thresholds**, lint, type-check, production build, Playwright smoke/device/**accessibility** suites. |
| `migration-contract` | Migrations 0007–0010 behave correctly on PostgreSQL **16 and 17** (idempotent replay, orphan preflight abort, grant revocation). |
| `schema-replay` | All 11 migrations replay on a disposable PG16 twice, then the schema is asserted: 14 tables, RLS on `users`/`venues`, restrictive deny policies, zero `anon`/`authenticated` grants, `service_role` preserved. Then runs the database-backed invariant suite. |
| `auth-boundary` | Real JWT verification against a local Supabase-Auth-compatible stub: customer reaches `/guest`, is denied `/admin`; admin reaches `/admin` and the admin API; forged and expired tokens are rejected; the `public.users` mirror row is written. |

Coverage is a ratchet, not an aspiration: `vitest.config.ts` fails the build below
43% statements / 39% branches / 38% functions / 45% lines (measured baseline
43.8 / 39.9 / 38.7 / 45.6 over `lib/**` and `app/actions/**`). Raise the numbers
as coverage grows; never lower them to make a build pass.

## 3. Local verification recipes

```bash
# Schema replay on a plain PostgreSQL (needs service_role/anon/auth surface)
npm run db:bootstrap
npm run db:migrate
npx vitest run db/schema.integration.test.ts

# Auth boundary (no Supabase project, no secrets, no network)
node test/support/supabase-auth-stub.mjs &
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npm run build
E2E_AUTH_STUB=1 E2E_AUTH_STUB_KEYS=/tmp/citiviser-auth-stub-keys.json \
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 DATABASE_URL=... \
  npx playwright test tests/e2e/auth-boundary.spec.ts
```

## 4. Measured baseline (single Node process, local PG16)

`npx autocannon -c 50 -d 8` against `next start`:

| Route | Requests/sec | p50 | p99 | Errors / non-2xx |
|---|---|---|---|---|
| `/` | 76 | 601 ms | 1201 ms | 0 / 0 |
| `/venues` | 133 | 362 ms | 568 ms | 0 / 0 |

`/` is the slowest surface: it is `force-dynamic` and renders the full landing
page (listings + journal + JSON-LD) per request. Under a serverless platform this
is the first place to add caching or to split the hero from the data-dependent
sections. Treat these numbers as a regression baseline, not a capacity promise.

## 5. Accessibility

`tests/e2e/a11y.spec.ts` runs axe-core (WCAG 2.0/2.1/2.2 A+AA) on `/`, `/venues`,
`/blog`, `/about` and `/contact`, failing on serious or critical violations. It
freezes animations before analysing, because contrast measured mid-fade is not
the settled value. Fixes made to reach zero: brand accent `ember` darkened from
`#f26b21` to `#c2410c` (white-on-orange was 3.0:1), `text-slate-400/500` body
copy darkened, decorative step numbers darkened, the loading skeleton's invalid
`aria-label` replaced with `role="status"` + visually hidden text, and the
`generateVoiceProps` helper no longer overrides accessible names on elements that
already have visible text (WCAG 2.5.3).

## 6. Backup / restore

See `BACKUP.md` for RTO/RPO, PITR and the schema rebuild path (`db:bootstrap` +
`db:migrate`). The replay path is exercised by CI on every push.
