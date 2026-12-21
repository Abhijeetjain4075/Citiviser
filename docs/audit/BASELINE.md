# Baseline — Citiviser, 21 December 2026

Snapshot taken before any remediation in this programme. Every later claim is
compared against this file.

## Repository

| Item | Value |
| --- | --- |
| Repository | `AbhijeetJain4075/Citiviser` (public) |
| Default branch | `main` |
| `main` commit | `02222d3567039279a4782f50a058aea24fc11fe3` |
| Working branch | `fix/auth-identity-lifecycle-2026-12-20` |
| Branch head at snapshot | `4641bb67c3f72a8621c2c199fa82f40b1453b164` |
| Ahead / behind `main` | 15 ahead, 0 behind |
| Open PRs reviewed | #134 (migration hygiene, adds `0019_align_legacy_nullability.sql`), #123 (earlier identity work) |
| Workflow runs on branch | **0** (`total_count: 0` for the branch) |
| Branch protection on `main` | Not readable / not configured; endpoint returned no protection data |
| Production deployment | Vercel `dpl_C3Fqm7X8bWeCC4Z5BCGjMv1gsvwc`, READY, SHA `02222d3` |

## Live Supabase project

| Item | Value |
| --- | --- |
| Project | `Citiviser`, ref `ckdcdelruphylesnmwjv` |
| Region / engine | `ap-northeast-2`, PostgreSQL 17 |
| Plan | Free |
| Public tables | 15 |
| Tables with RLS | 15 |
| Tables with FORCE RLS | 0 |
| Grants held by `anon` / `authenticated` on public tables | 0 |
| Drizzle ledger entries | 19 |
| Supabase migration-history entries | 24 |
| Storage buckets / objects | 0 / 0 |

## Row counts (live, aggregate only)

| Table | Rows |
| --- | --- |
| `public.users` | 13 |
| `public.venues` | 0 |
| `public.leads` | 0 |
| `public.bookings` | 0 |
| `public.venue_reviews` | 0 |
| `public.blogs` | 122 |
| `public.notifications` | 9 |
| `public.audit_log` | 4 |
| `public.moderation_logs` | 0 |
| `public.error_logs` | 2 |
| `public.utr_ledger` | 0 |
| `public.rate_limits` | 3 |
| `public.pipeline_runs` | 0 |
| `public.pipeline_saves` | 0 |
| `public.citiviser_mcp_oauth_resource_clients` | 1 |

## Identity baseline

| Measure | Value |
| --- | --- |
| Profiles | 13 |
| Canonical (`id = supabase_uid`) | 2 |
| Profiles with a non-blank `supabase_uid` | 13 |
| Distinct `supabase_uid` values | 2 |
| Duplicate UID groups | 1 |
| Rows in that group | 12 |
| Extra claims in that group | 11 |
| Maximum claims for one UID | 12 |
| Profiles with a `firebase_uid` | 11 |
| Auth users | 5 |
| Auth users without a canonical profile | 3 |
| Soft-deleted profiles | 0 |
| Profiles with `is_admin` | 1 |
| Profiles with `is_host` | 1 |

The 12-row group is the blocking identity problem. It is not a reporting
artefact: two distinct UIDs are claimed by 13 rows.

## What this baseline does not prove

- That a usable production backup exists. No backup inventory was readable.
- That a restore works. No restore was performed.
- That the deployed Edge Function still matches `main` byte-for-byte. That
  claim is from the 21 December external audit and was not re-downloaded here.
- That OAuth is usable end to end. No consent record exists and the allowlist
  row is disabled.
- That `main` is protected. The protection endpoint has no data.

## Source of each figure

- Git: `git rev-parse`, `git rev-list --left-right --count`, `git log`.
- Workflow runs and protection: GitHub integration calls in this session.
- Database: read-only SQL against `ckdcdelruphylesnmwjv` in this session
  (`supabase_migrations.schema_migrations`, `drizzle.__drizzle_migrations`,
  `pg_class`, aggregate queries on `public.users`).
