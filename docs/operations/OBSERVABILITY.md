# Observability

## Log rules

- Never log: raw UID, email, phone, token, authorization code, client secret,
  database URL, UTR, KYC document URL, request body.
- For correlation use `correlationId()` (`lib/logPrivacy.ts`): a stable,
  non-reversible digest.
- Error codes are logged only when they match `^[0-9A-Z_]{1,16}$`.

## Events that must be observable

| Event | Where | Signal |
| --- | --- | --- |
| Auth failure | `lib/auth.ts` | `[auth]` warn/error, redacted |
| Identity conflict | `lib/auth.ts` | `[auth] identity mapping conflict` |
| Deleted account | `lib/auth.ts` | `[auth] deleted account denied` |
| Profile mirror failure | `lib/auth.ts` | `[auth] profile mirror failed` + safe code |
| Contact conflict | `lib/supabase/mirror.ts` | `[auth-mirror]` + correlation id |
| OAuth callback error | `app/auth/callback` | provider error, no code exchange |
| Rate-limit trigger | `db/repo/rateLimit.ts` | key type only, never raw IP |
| Migration failure | migrate script | non-zero exit, SQLSTATE |

## Current signal quality

- One PostgreSQL `syntax error` event appeared in the 24-hour window. The
  statement text was not available through the log connector, so impact is
  unknown. Treat as F-20 until reproduced.
- Six Auth warnings and one Supavisor warning were seen. Not classified.
- No error-rate metric is available. Do not claim the application is error-free.

## Recommended additions (not implemented)

1. Alert on `IDENTITY_REVIEW_REQUIRED` rate > 0.
2. Alert on migration preflight abort.
3. Alert on `PROFILE_SYNC_UNAVAILABLE` spikes.
4. Alert on MCP audience/client rejections.
5. Daily aggregate identity check (duplicate UID groups must stay 0).

These need a monitoring destination. `SENTRY_DSN` presence in Vercel was not
confirmed here; no alerting provider is asserted.
