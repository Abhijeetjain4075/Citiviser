# Citiviser — Deployment Guide (Supabase + Vercel, current)

> Production data plane: Supabase Auth + Supabase Postgres (Drizzle) + Cloudinary + Groq server-only + Resend/Fast2SMS, deployed on Vercel. Firebase is retired (see `.github/README.md`). Where older sections below conflict, this header + `README.md` + `.env.example` win.

## 0. Prerequisites

- Vercel project linked to `Abhijeetjain4075/Citiviser:main`, Framework Next.js, Node 20+.
- Supabase project (Auth + Postgres + Realtime optional). Get: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL` (pooler 6543 for serverless).
- Cloudinary cloud + unsigned preset constrained to `citiviser/venues` (size/format limits).
- Groq API key (server-only). Resend + Fast2SMS as needed. `CRON_SECRET` long random. `ADMIN_EMAIL` bootstrap + `NEXT_PUBLIC_APP_URL`.

## 1. Vercel Env (Production + Preview)

Set from `.env.example` — never commit real values. Required: Supabase URL/anon/service/JWT, `DATABASE_URL`, `ADMIN_EMAIL`, `NEXT_PUBLIC_APP_URL=https://citiviser.vercel.app`, `CRON_SECRET`, `GROQ_API_KEY`, Cloudinary name/preset. Optional: Resend, Fast2SMS, Sentry DSN, Clarity (currently hardcoded — move to env), IndexNow.

## 2. Database

- `npm run db:generate` on schema change, commit `db/migrations/*` + `meta/_journal.json`.
- Apply via Supabase SQL editor or `npm run db:migrate` (`DATABASE_URL` pooler). RLS policies in `0002/0004` are defense-in-depth; app uses service-role/owner bypass.
- Seed once with `SEED_DATABASE=true` only on first deploy, then unset.

## 3. Crons (Hobby: max 2)

`vercel.json` schedules exactly two entries — the Hobby plan maximum: `/api/cron/retention 30 2 * * *` + `/api/seo/index-all 0 14 * * *`. Each requires `Authorization: Bearer CRON_SECRET`. Not scheduled: `/api/cron/runPipeline`, `/api/cron/auto-blog`, `/api/scraper/fuel-pump` — the routes still exist and authenticate identically, so trigger them from an external scheduler with the bearer header (or add them to `vercel.json` after upgrading the plan). Do not assume the lead pipeline runs on its own.

## 4. Verify

- `npm run type-check && npm run test && npm run build` green.
- `/api/health` 200, `/robots.txt`, `/sitemap.xml`, `/feed.xml` resolve to canonical `https://citiviser.vercel.app`.
- Auth: Google OAuth + OTP login, `/admin` break-glass with verified `ADMIN_EMAIL`.
- Booking: inquire → quote → UPI 20% → UTR 12-char → host confirm (P2P, platform never holds funds).

---
Legacy Firebase notes retained below for history only. Do not follow.
---

# Citiviser — Deployment Guide

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

> **SECURITY NOTE:** An earlier version of this file had real, live credential
> values (a Firebase API key and a Groq API key) hardcoded directly in the
> tables below. Neither should ever be typed into a committed file — see
> `.env.example` for the correct, value-free reference. If you are reading
> an older commit of this file, treat any key shown in it as compromised
> and rotate it (regenerate at the source, e.g. console.groq.com for a
> Groq key) rather than assume removing it from a later commit is
> sufficient — git history retains old file versions regardless.

## Step 1: GitHub Setup

1. Go to github.com → New Repository → name it `citiviser`
2. Push this repository's contents to the new repo's root
3. **IMPORTANT:** Never commit `.env.local` or any file containing real
   credential values — `.gitignore` already excludes `.env*` by default;
   don't override that.

Actual current repo structure (verified against the live tree — this
supersedes any older version of this section):
```
citiviser/
├── app/
│   ├── actions/       ← Server Actions (booking, venue, blog, admin)
│   ├── api/           ← Route handlers (contact, ai-chat, cron, scraper)
│   └── ...             (routes — see "What Each Page Does" below)
├── agents/            ← Arthashastra role charters (see knowledge/arthashastra.md)
├── components/
├── council/           ← Decision/task/activity logs
├── docs/              ← PRD.md, TRD.md, DESIGN.md, this file
├── knowledge/         ← Vision, decisions, customers, competitors, vendors
├── lib/
├── types/
├── firestore.rules
├── firestore.indexes.json
├── storage.rules
├── firebase.json      ← required for the GitHub Actions rules-deploy workflow
├── .firebaserc
├── package.json
├── next.config.mjs    ← NOT next.config.ts — corrected from an earlier version
├── tailwind.config.ts
├── tsconfig.json
├── .env.example
└── .gitignore
```

**Note:** there is deliberately no `middleware.ts` in this project. An
earlier attempt at one assumed a `/login` page route that doesn't exist —
this app's actual login pattern is an in-page `LoginModal` component. See
`docs/TRD.md` §11 for the full history if useful context.

---

## Step 2: Vercel Environment Variables

Go to: **vercel.com → Your Project → Settings → Environment Variables**

Add each of these (set to Production + Preview + Development). Get the
actual values from your own Firebase Console and Groq dashboard — **never
copy real values into this file or any other committed file.**

| Variable Name | Where to find it |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | Firebase Console → Project Settings → General → Web app config |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | Same location |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | Same location |
| `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` | Same location |
| `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID` | Same location |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | Same location |
| `FIREBASE_ADMIN_PROJECT_ID` | Same as `NEXT_PUBLIC_FIREBASE_PROJECT_ID` |
| `FIREBASE_ADMIN_CLIENT_EMAIL` | Firebase Console → Project Settings → Service Accounts → Generate new private key (downloads a JSON containing this) |
| `FIREBASE_ADMIN_PRIVATE_KEY` | Same JSON file — paste the full key including `-----BEGIN` and `-----END` lines |
| `GROQ_API_KEY` | console.groq.com → API Keys |
| `ADMIN_EMAIL` | The bootstrap admin account's email — see `docs/TRD.md` §5 and `lib/auth.ts` on how this interacts with the multi-admin custom-claims system |
| `NEXT_PUBLIC_ADMIN_EMAIL` | Same value as `ADMIN_EMAIL` — this one is client-visible, used for UI gating only; real authorization always happens server-side |
| `NEXT_PUBLIC_APP_URL` | Your deployed URL, e.g. `https://citiviser.vercel.app` |

For GitHub Actions (Firebase rules/indexes/storage deployment — a
**separate** deployment target from Vercel, see `docs/DESIGN.md` §7):
add `FIREBASE_SERVICE_ACCOUNT` (the full service-account JSON) and
`FIREBASE_PROJECT_ID` as **repository secrets** (Settings → Secrets and
variables → Actions), not as Vercel environment variables.

---

## Step 3: Firebase Console Setup

### Enable Authentication
1. Firebase Console → Authentication → Sign-in method
2. Enable **Google** provider
3. Enable **Phone** provider (used for unclaimed-venue host verification — see `docs/DESIGN.md` ADR-003)
4. Enable **Anonymous** provider (used for pre-auth during guest inquiry submission)
5. Add your deployed domain to Authorized domains

### Deploy Firestore Security Rules, Indexes, and Storage Rules
The GitHub Actions workflow (`.github/workflows/firebase-deploy.yml`) handles
this automatically on any push touching `firestore.rules`,
`firestore.indexes.json`, or `storage.rules` — **check the Actions tab to
confirm it actually ran and succeeded** after such a push; a green Vercel
deployment does not mean these are live (see `docs/DESIGN.md` §7 — this
has silently failed to trigger before).

Manual fallback (only if the Action isn't set up yet):
```
firebase deploy --only firestore:rules,firestore:indexes,storage:rules --project <your-project-id>
```

---

## Step 4: Deploy

1. Push to `main` → Vercel auto-deploys the application.
2. Separately confirm the Firebase rules/indexes/storage Action succeeded (Step 3).

---

## What Each Page Actually Does

Reflects the real, current booking flow (a lead → quote → payment funnel,
not a single fixed-price instant-book flow — see `docs/PRD.md` §7.2 for
the full functional spec):

| URL | What it does |
|---|---|
| `/` | Homepage — featured venues, stats, city explorer, blog |
| `/venues` | Browse/filter venues via `?city=` and `?category=` query params |
| `/venues/[slug]` | Full venue detail page |
| `/inquire/[venueId]` | Guest submits an inquiry (date, guest count, requirements) — creates a lead |
| `/track/[leadId]` | Guest's real-time lead status (new → quoted → pending_utr → accepted) |
| `/host/quote/[leadId]` | Host's quote-submission gateway — Google-login-gated for claimed venues, Phone OTP for unclaimed |
| `/booking/[venueId]?leadId=...` | Guest pays the advance via UPI and submits their UTR for verification |
| `/blog`, `/blog/[slug]` | Blog listing and articles (AI-verified before publishing) |
| `/guest` | Guest's own booking history |
| `/host`, `/host/listings`, `/host/bookings` | Host onboarding, listing management, booking management |
| `/admin` | Internal moderation panel — admin access via custom claims or the bootstrap `ADMIN_EMAIL`, see `docs/TRD.md` §5 |
| `/admin/team` | Grant or revoke admin access for other accounts |
| `/terms`, `/privacy` | Legal pages |

---

## Questions?

See `docs/README.md` for the full documentation index (PRD, TRD, DESIGN)
before reaching for a contact email — most operational questions are
already answered there in more depth than this file covers.
