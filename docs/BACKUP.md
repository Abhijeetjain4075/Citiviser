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

Migrations are the source of truth: `npm run db:migrate` replays `db/migrations/*` + `meta/_journal.json` (currently through `0010_revoke_unneeded_postgrest_privileges`). RLS policies live in `0002`/`0004`/`0006`/`0007` — re-verified post-restore via:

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

## 5. Quarterly drill (checklist)

- [ ] Restore latest dump to a scratch Supabase project
- [ ] Run `tsc`, `vitest`, `next build` against scratch `DATABASE_URL`
- [ ] Spot-check login, venue browse, lead→quote→UTR read path
- [ ] Rotate `CRON_SECRET` after drill if it was exercised
- [ ] Log drill date + result in `council/tasks.log`
