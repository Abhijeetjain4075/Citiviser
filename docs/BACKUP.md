# Citiviser — Backup & Restore Runbook

> RTO 4h / RPO 24h (Supabase PITR). All schema is versioned in `db/migrations/*` — git is the schema backup. This doc covers data.

## 1. What gets backed up (and where)

| Data | Source of truth | Backup |
|---|---|---|
| Postgres (venues, leads, bookings, users, blogs, audit) | Supabase Postgres | Supabase daily PITR + manual `pg_dump` before releases |
| Images | Cloudinary (`citiviser/venues`) | Cloudinary cloud (no separate backup; keep originals client-side for re-upload) |
| Auth users | Supabase Auth | Included in Supabase project backup; break-glass `ADMIN_EMAIL` in Vercel env |
| Env/secrets | Vercel project settings | Export on rotation; never commit (see `.env.example`) |

## 2. Pre-release snapshot (manual)

```bash
# Transaction-pooler URL from Supabase → Database → Connection string (6543)
pg_dump "postgresql://postgres.YOUR_REF:password@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require" \
  --format=custom --file="citiviser-$(date +%F).dump"
```

Store the dump encrypted (age/sops) outside the repo. Verify with `pg_restore --list`.

## 3. Point-in-time recovery

Supabase Dashboard → Database → Backups → Restore to new project → verify → swap `DATABASE_URL` + Supabase URL/keys in Vercel → redeploy. Never restore over prod in place.

## 4. Schema-only rebuild

Migrations are the source of truth: `npm run db:migrate` replays `db/migrations/*` + `meta/_journal.json` (currently through `0011_public_directory_index`, built `CONCURRENTLY` — see `docs/OPERATIONS.md` §4). RLS policies live in `0002`/`0004`/`0006`/`0007` — re-verified post-restore via:

```sql
SELECT policyname FROM pg_policies WHERE tablename = 'users';
-- expect users_select_own_or_admin (never users_select_all)
```

### Rebuilding into a non-Supabase PostgreSQL

The migrations assume Supabase's platform surface (the `anon`, `authenticated`
and `service_role` roles plus the `auth` schema and `auth.uid()`). A plain
PostgreSQL instance — a CI container, a local cluster, a scratch restore — has
none of it, so replay fails before the first table. Install that surface first:

```bash
DATABASE_URL="postgresql://postgres@127.0.0.1:5432/citiviser" npm run db:bootstrap
DATABASE_URL="postgresql://postgres@127.0.0.1:5432/citiviser" npm run db:migrate
```

`db/bootstrap/supabase-surface.sql` is idempotent and a no-op on a real Supabase
project. CI's `schema-replay` job runs exactly this sequence on PostgreSQL 16 on
every push, so a migration that cannot replay fails the build rather than the
restore.

## 5. Drill log

A dump that has never been restored is not a backup. **Executed 2026-12-03**
against PostgreSQL 16 with a production-shaped dataset (200,003 venues, 20,000
leads, 20,000 bookings, 36 users):

```bash
pg_dump  --format=custom --file=drill.dump  "$DATABASE_URL"   # 7.4 MB, 210 TOC entries, 2.2 s
createdb citiviser_restored
pg_restore --exit-on-error -d citiviser_restored drill.dump     # 5.0 s, exit 0
```

Result — source and restored database compared directly:

| Check | Source | Restored |
|---|---|---|
| users / venues / leads / bookings / blogs | 36 / 200,003 / 20,000 / 20,000 / 1 | identical |
| indexes (public) | 60 | 60 |
| RLS policies (public) | 33 | 33 |
| foreign keys | 19 | 19 |
| tables with RLS enabled | 14 | 14 |
| `anon` INSERT on `venues`, `anon` SELECT on `users` | false / false | false / false |
| `service_role` SELECT on `venues` | true | true |

Constraints, policies and the data-API lockdown all survive a round trip, so a
restore does not silently reopen the table grants the migrations close.

## 6. Quarterly drill (checklist)

- [ ] Restore latest dump to a scratch Supabase project
- [ ] Run `tsc`, `vitest`, `next build` against scratch `DATABASE_URL`
- [ ] Spot-check login, venue browse, lead→quote→UTR read path
- [ ] Rotate `CRON_SECRET` after drill if it was exercised
- [ ] Log drill date + result in `council/tasks.log`
