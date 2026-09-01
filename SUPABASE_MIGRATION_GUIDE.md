# Migrating Citiviser from Firebase → Supabase — Step-by-step

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

> **Audience:** You (the operator). This document tells you exactly
> what to do, in order, with copy-pasteable commands. It assumes you
> have shell access to your environment and the credentials listed
> at the bottom.

---

## What I already did (the code side)

1. **Database layer** — Firestore was replaced with Postgres (Drizzle ORM) in the previous wave of work. The schema is in `db/schema/*` and the data access layer is in `db/repo/*`. The Firestore stub (`adminDb` in `lib/firebaseAdmin.ts`) is still in place for any code that hasn't been ported, but it throws at runtime.

2. **Auth layer** — `lib/auth.ts`, `lib/edgeAuth.ts`, and `components/AuthProvider.tsx` were rewritten to use **Supabase Auth** with the `jose` library for JWT verification. The cookie is `citiviser_token` and holds a Supabase-issued JWT.

3. **OAuth callback** — `app/auth/callback/route.ts` handles the Google / phone / magic-link callback and writes the session cookie.

4. **Two migration scripts** were added:
   - `scripts/migrate-from-firebase.ts` — exports Firestore data → Postgres
   - `scripts/invite-users-to-supabase.ts` — invites the existing public.users into Supabase Auth via magic-link email

Both scripts are **idempotent** — running them twice is safe. They write a `.migration-report.json` / `.invite-report.json` so you can see what happened.

---

## Credentials you need to provide

Open `.env` and set these values:

### 1. Supabase (REQUIRED for the new auth layer)

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API → Project API keys → `anon` `public` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API → Project API keys → `service_role` (server-only — never expose to the client!) |
| `SUPABASE_JWT_SECRET` | Supabase → Project Settings → API → JWT Settings → JWT Secret |
| `NEXT_PUBLIC_SUPABASE_PROJECT_REF` | Supabase → Project Settings → General → Reference ID |
| `DATABASE_URL` | Supabase → Project Settings → Database → Connection string → **Transaction pooler** (port 6543) for the runtime, **Session pooler** (port 5432) for migrations |

### 2. Firebase (REQUIRED only for the one-time data export)

| Variable | Where to get it |
|---|---|
| `FIREBASE_ADMIN_PROJECT_ID` | Firebase Console → Project Settings → General → Project ID |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Firebase Console → Project Settings → Service Accounts → Generate new private key → `client_email` |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Same private key JSON → `private_key` (paste with `\n` literals preserved) |
| `FIREBASE_ADMIN_DATABASE_URL` | `https://<project-id>.firebaseio.com` (or `.firebasestorage.app` if newer) |

After the migration runs once, you can delete these. Until then, **don't** — the script needs them.

### 3. Other (already documented, no change)

- `ADMIN_EMAIL` — the email of the admin user (used by `requireAdmin()`)
- `RESEND_API_KEY`, `EMAIL_FROM` — for transactional email
- `FAST2SMS_API_KEY` — for SMS
- `INDEXNOW_API_KEY`, `INDEXNOW_HOST` — for SEO ping
- `GOOGLE_SHEET_WEBHOOK_URL` — for the lead-pipeline
- `CRON_SECRET` — for the cron routes
- `NEXT_PUBLIC_TWITTER_HANDLE`, `NEXT_PUBLIC_FB_APP_ID`, `NEXT_PUBLIC_ENS_DOMAIN` — for SEO
- `CLOUDINARY_*` — for image uploads (still on Cloudinary)
- `SENTRY_DSN` — for error reporting (optional but recommended)
- `SECURITY_CONTACT_EMAIL`, `SECURITY_DISCLOSURE_URL` — for `/.well-known/security.txt`

### 4. Where I need help from you

- **Supabase project creation** — create a free project at https://supabase.com. Once it exists, copy the values above into Vercel.
- **Email template** — Supabase sends the invite email using its built-in template. If you want a custom template, configure it in Supabase → Authentication → Email Templates.
- **OAuth providers** — to enable Google sign-in: Supabase → Authentication → Providers → Google → toggle on → paste your Google OAuth client ID and secret. Same for any other provider you want (Facebook, Apple, GitHub, etc.).
- **Phone auth** — Supabase → Authentication → Providers → Phone → enable and configure a Twilio account (this is a paid service; you can skip phone auth for now and rely on email magic links).

---

## Deployment order (run these commands, in order)

### Phase 0 — One-time setup

```bash
# 1. Install deps
npm install

# 2. Apply Drizzle migrations to the Supabase Postgres database
npm run db:migrate
```

This creates 11 tables, 13 indexes, the audit log, the UTR ledger, the moderation logs, and the supabase_uid/firebase_uid columns on users.

### Phase 1 — One-time Firebase → Postgres data export

```bash
# 3. Migrate Firestore collections to Postgres
npm run db:migrate:firebase
```

This reads every doc in your Firestore `users`, `venues`, `reviews`, `leads`, `bookings`, `blogs`, `notifications`, `error_logs`, and `utrLedger` collections and writes them to the matching Postgres tables. The script is idempotent — re-running it is safe.

When it's done, open `.migration-report.json` and confirm:
- `totalMigrated` matches roughly the number of docs in your Firestore project
- `totalFailed` is 0 (or close to it)
- For any failed rows, check the `failedIds` list and inspect those Firestore docs manually

### Phase 2 — Invite users into Supabase Auth

```bash
# 4. Invite every public.user into Supabase Auth via magic-link email
npm run auth:invite:supabase
```

This calls `supabase.auth.admin.inviteUserByEmail()` for every user row. Each user receives an email with a magic link. When they click the link, they're signed in and their `public.users.supabase_uid` is automatically linked to the new Supabase user.id (via `lib/supabase/mirror.ts`).

The script is throttled to 200ms between invites (Supabase's free tier allows 60 invites/min).

When it's done, open `.invite-report.json` and confirm:
- `totalOk` matches the user count
- `totalFailed` is 0

If a user is already in Supabase Auth, the script links their existing Supabase user.id to the public.users row instead of creating a duplicate.

### Phase 3 — Deploy

```bash
# 5. Deploy to Vercel (or your platform of choice)
vercel deploy --prod
```

Before deploying, make sure all the env vars from the table above are set in Vercel → Project Settings → Environment Variables.

### Phase 4 — Verify

After deploy, hit the following URLs and confirm they work:

| URL | Expected |
|---|---|
| `https://your-domain.com/api/health` | 200 + JSON with `ok: true` and `checks.postgres.ok: true` |
| `https://your-domain.com/` | 200 + the homepage renders |
| `https://your-domain.com/venues` | 200 + the venue list renders |
| `https://your-domain.com/blog` | 200 + the blog list renders |
| `https://your-domain.com/auth/callback?code=...` | redirects to `/` with a session cookie set |

Then sign in with your admin email (the one in `ADMIN_EMAIL`). You should land on the home page with a `citiviser_token` cookie. Visit `/admin` — it should NOT redirect you (i.e. you're an admin).

---

## If you hit problems

| Symptom | Cause | Fix |
|---|---|---|
| `[/api/health] checks.postgres.ok: false` | Wrong DATABASE_URL or Supabase project paused | Check the connection string; unpause the project in Supabase → Settings → General |
| `/admin` redirects to `?auth=required` | ADMIN_EMAIL doesn't match your signed-in email | Update `ADMIN_EMAIL` in Vercel to match your actual admin email |
| `Error: SUPABASE_JWT_SECRET is required` | Missing env var in Vercel | Set it in Project Settings → Environment Variables |
| `403 Forbidden: Admin access required` on `/admin` | Your user isn't in `auth.users.app_metadata.role = "admin"` | Run this SQL: `UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data \|\| '{"role":"admin"}'::jsonb WHERE email = 'YOUR_ADMIN_EMAIL';` |
| Migration script reports 0 docs in collection X | Wrong `FIREBASE_ADMIN_DATABASE_URL` or wrong project | Check the URL matches your Firebase project ID |
| Invite script reports "Email rate limit exceeded" | Supabase free tier is 60 invites/min | Wait a minute and re-run with `--only=user@email.com` |
| Booking page crashes with "adminDb" error | The page still uses the Firestore stub | Port the page to use `db/repo/*` (see the fix-pages commit for examples) |

---

## What's still on Firebase (and how to migrate it)

| Firebase product | Status | When to migrate |
|---|---|---|
| Firebase Auth | **Replaced by Supabase Auth** | Now |
| Firebase Storage (image uploads) | Still in use | Migrate to Supabase Storage when convenient — set up a bucket, copy images, swap the upload helper. The code path is small (`adminStorage` in `lib/firebaseAdmin.ts`). |
| Firebase Hosting | Not in use (Vercel handles hosting) | n/a |

---

## When you're ready to delete Firebase

After Phase 1 (the migration) and Phase 2 (the invites) both report success, AND your `auth.users` and `public.users` tables are in sync, you can:

1. Delete the Firebase project at https://console.firebase.google.com (Settings → Project Settings → Delete project)
2. Delete the `firebase_*` env vars from Vercel
3. Delete `lib/firebaseAdmin.ts`'s Firebase Storage export
4. Uninstall `firebase-admin` from `package.json`

The Firestore-stub `adminDb` will keep throwing on any leftover page, which is the signal that you have a page that still needs porting.
