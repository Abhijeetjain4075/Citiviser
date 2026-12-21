# Incident response

## Symptoms and first checks

| Symptom | First check | Do not |
| --- | --- | --- |
| Users get 409 `IDENTITY_REVIEW_REQUIRED` | Count duplicate UID groups; read `[auth] identity mapping conflict` logs | Change identity rows to make the error stop |
| Users get 403 `ACCOUNT_DELETED` | Confirm `deleted_at` on the canonical row | Clear `deleted_at` without approval |
| Users get 503 `PROFILE_SYNC_UNAVAILABLE` | Database reachability, owner connection limits | Add a fallback that returns a caller without a profile |
| Everyone is signed out | Token issuer/audience env, clock skew | Disable claim checks |
| MCP connector fails | OAuth allowlist row, `aud` on the token, client id env | Turn on generic `authenticated` audience |
| Booking/lead writes fail | RLS/grants unchanged? migration applied? | Grant `authenticated` table access |
| Migration aborts | Preflight output | Remove or weaken the preflight |

## Identity incident playbook

1. Declare: "identity integrity incident".
2. Freeze writes to `public.users` if rows are changing wrongly.
3. Take an export before any repair.
4. Build or update the crosswalk from `docs/remediation/IDENTITY_RECONCILIATION_PROCEDURE.md`.
5. Repair only from recorded prior values.
6. Re-run the duplicate preflight and the canonical check.
7. Record who decided what.

## Communication

Tell affected users only what is known: "your account needs a manual identity
review". Do not disclose another person's data, even as an example.

## Evidence to keep

Timestamped logs (redacted), SQL executed, row counts before/after, deployment
SHA, and the approval record. Never paste a token or a raw UID into the report.

## Secrets

If a credential may have leaked: rotate it in the provider, not in a commit.
Never paste the new value in chat or a report.
