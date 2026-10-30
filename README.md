# Citiviser

> Citiviser helps people discover event venues and stays and request quotes from published hosts — zero commission, with direct UPI payments to hosts after quote acceptance.

**Live:** [citiviser.vercel.app](https://citiviser.vercel.app)

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [Routes](#routes)
- [Architecture](#architecture)
- [Security Model](#security-model)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [License](#license)
- [Contact](#contact)

---

## Overview

Citiviser is a booking platform that helps users discover and book event venues (banquet halls, farmhouses, resorts, marriage gardens, rooftops, etc.) and premium stays across India — without going through multiple calls or middlemen.

Key differentiators:

- **Zero commission** — guests pay hosts directly via UPI. Guest commission 0%, host commission 0%, platform fee ₹0. Citiviser never holds guest funds.
- **AI-assisted listing enrichment** — AI can help organize descriptions and content; it does not verify ownership, host identity, physical condition, availability, payment receipt, or fraud risk.
- **Instant discovery** — filter by city, capacity, budget, and venue type
- **Host-friendly** — lightweight mobile-first onboarding with AI-assisted listing creation
- **Host-confirmed booking** — the host checks their own bank statement before confirming; a submitted UTR/reference is a claim, not proof of receipt or a confirmed booking.

---

## Features

### For Guests
- Browse and filter published venue listings by city, type, capacity, and budget
- View listing pages with available photos and host-supplied details and amenities; publication is not proof of ownership or availability.
- Lead-based quote flow: inquire → host quotes → pay 20% advance via UPI → submit UTR → host confirms
- Direct-flow booking with concrete date + time slot
- Personalized feed based on city and venue-type preferences
- Recently viewed venues, share bar, and PWA install support
- "My Bookings" dashboard to track status and cancel

### For Hosts
- AI-enhanced venue listing creation
- Claim unclaimed (OSM-scraped) venues with a verified session
- Photo upload via Cloudinary with AI image analysis
- Quote management, UTR verification, booking confirm/cancel
- Free CRM: listings + bookings dashboards

### For Admins
- AI-driven CRM at `/admin` (server-verified admin role)
- Approve/reject pending venue listings
- Verify blog submissions and publish announcements
- Lead management, error-log triage, team role management

### Platform-wide
- Blog/journal with AI-scored articles (server-sanitized HTML, allowlisted)
- Live notification bell (Supabase Realtime when enabled, authenticated polling otherwise)
- Global error boundary + error monitoring
- SEO: schema.org markup, sitemap, RSS feed (`/feed.xml`), robots.txt, IndexNow — **no fabricated ratings, reviews, or inventory** (empty city pages are `noindex`)
- PWA support with service worker (network-only passthrough; nothing private is cached)
- Email (Resend) and SMS (Fast2SMS) notifications

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | [Next.js 16](https://nextjs.org) (App Router, Turbopack) |
| Language | TypeScript |
| UI | React 19, Tailwind CSS 3, Lucide icons |
| Auth | **Supabase Auth** (Google OAuth + magic-link email OTP + phone) |
| Database | **PostgreSQL (Supabase Postgres)** via Drizzle ORM |
| Storage | Cloudinary (images) |
| AI | Groq SDK (LLM inference, server-side only) |
| Validation | Zod (every server action + API input) |
| Email | Resend |
| SMS | Fast2SMS (India) |
| Analytics | Vercel Analytics, Speed Insights, Microsoft Clarity |
| Observability | Sentry (optional), audit_log table, /api/health |
| Deployment | Vercel |

> **Note:** Firebase (Auth/Firestore/Storage) was fully removed from the production architecture. The `users.firebase_uid` column exists only as a legacy identity backfill from the one-time data migration.

---

## Project Structure

```
citiviser/
├── app/                     # Next.js App Router pages & API routes
│   ├── [city]/              # Dynamic city landing pages (noindex when empty)
│   ├── actions/             # Server actions (booking, venue, blog, admin, leads, preferences)
│   ├── admin/               # Admin CRM (server-verified via requireAdmin)
│   ├── api/                 # API routes (venues, bookings, notifications, cron, AI, health…)
│   ├── auth/callback/       # Supabase OAuth code exchange
│   ├── blog/                # Blog listing + write/read
│   ├── booking/             # Checkout flow (quote → UPI → UTR)
│   ├── guest/               # My bookings dashboard
│   ├── host/                # Host listings, bookings, quote gateway
│   ├── venues/              # Browse + detail pages
│   ├── feed.xml/            # RSS feed
│   ├── robots.ts            # robots.txt generator
│   ├── sitemap.ts           # sitemap.xml generator
│   ├── layout.tsx           # Root layout
│   └── page.tsx             # Homepage
├── components/              # Shared React components
├── hooks/                   # useRealtime (Supabase Realtime/polling), useUserPreferences, …
├── lib/
│   ├── auth.ts              # requireAuth/requireAdmin — verified Supabase JWT (HS256, jose)
│   ├── edgeAuth.ts          # Edge-runtime JWT verification (proxy.ts)
│   ├── supabase/            # server.ts (service-role), client.ts (anon), mirror.ts (auth mirror)
│   ├── sanitizeServer.ts    # Server-side HTML sanitization (isomorphic-dompurify)
│   ├── sanitize.tsx         # Client-side SafeHtml component (defense layer 2)
│   ├── safeUrl.ts           # SSRF guard for outbound scrapes
│   ├── groq.ts              # Groq AI client (server-only)
│   ├── rateLimit.ts         # Distributed Postgres rate limiting
│   ├── audit.ts             # Audit logging
│   └── …
├── db/
│   ├── schema/              # Drizzle schema (users, venues, leads, bookings, blogs, notifications…)
│   ├── repo/                # Data access layer
│   ├── migrations/          # SQL migrations (0000–0012 in this branch; production state must be checked)
│   ├── client.ts            # postgres-js connection (pooler-safe)
│   └── transaction.ts       # dbAtomic() — real BEGIN/COMMIT transactions
├── automation/              # Legacy discovery/Sheets code (execution paused pending provider approval)
├── scripts/                 # migrate.ts, seed.ts, invite-users-to-supabase.ts
├── types/                   # Shared TypeScript types
├── proxy.ts                 # Edge middleware: admin/auth route protection + security headers
├── vercel.json              # Vercel config + cron schedules
├── next.config.mjs          # Next.js config + CSP + security headers
├── drizzle.config.ts        # Drizzle Kit config
└── docs/                    # PRD, TRD, DESIGN, DATABASE, DEPLOYMENT…
```

---

## Getting Started

### Prerequisites

- **Node.js** ≥ 20
- **npm**
- A **Supabase** project (Auth + Postgres enabled)
- A **Groq** API key (AI features)
- A **Cloudinary** account (image uploads)
- *(Optional)* Resend + Fast2SMS keys for notifications

### Setup

1. **Clone the repo**
   ```bash
   git clone https://github.com/Abhijeetjain4075/Citiviser.git
   cd Citiviser
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Supabase, Groq, and Cloudinary credentials (see below).

4. **Apply database migrations**
   ```bash
   npm run db:migrate
   ```

5. **Run the dev server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

Copy `.env.example` to `.env.local` and fill in the values.

### Supabase
| Variable | Scope | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Anonymous key (browser client) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-only** | Service role key — bypasses RLS; never expose |
| `SUPABASE_JWT_SECRET` | **server-only** | HS256 secret used to verify session JWTs (required in production) |
| `NEXT_PUBLIC_SUPABASE_PROJECT_REF` | public | Optional; derived from the URL when unset |
| `NEXT_PUBLIC_SUPABASE_REALTIME_ENABLED` | public | Optional; `true` enables Supabase Realtime channels for notifications |
| `DATABASE_URL` | **server-only** | Postgres connection string (use the Supabase transaction pooler URL on Vercel) |

### AI & Media
| Variable | Description |
|---|---|
| `GROQ_API_KEY` | Groq API key (server-only) |
| `GROQ_MODEL_FAST` / `GROQ_MODEL_SMART` / `GROQ_MODEL_VISION` | Optional model overrides |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Cloudinary upload preset name. Account-side restrictions (allowed formats, size, folder, transformations, overwrite, moderation and delivery access) must be checked in Cloudinary; repository code cannot verify preset settings. |

### App & Notifications
| Variable | Description |
|---|---|
| `NEXT_PUBLIC_APP_URL` / `NEXT_PUBLIC_BASE_URL` | Public site URL |
| `ADMIN_EMAIL` | Bootstrap admin (break-glass; see Security Model) |
| `NEXT_PUBLIC_ADMIN_EMAIL` | Same value, mirrored for client-side UI gating only |
| `RESEND_API_KEY` | Resend API key (email) |
| `EMAIL_FROM` | "From" address for outbound emails |
| `FAST2SMS_API_KEY` | Fast2SMS API key (India SMS) |
| `CRON_SECRET` | Bearer secret protecting `/api/cron/*`, scraper, and SEO routes |
| `GOOGLE_SHEET_WEBHOOK_URL` | Lead-capture webhook (automation) |
| `INDEXNOW_API_KEY` / `INDEXNOW_HOST` | IndexNow SEO pings |
| `SENTRY_DSN` | Optional Sentry error reporting |

> **Never commit `.env.local` or production secrets.** Server secrets must never be exposed through `NEXT_PUBLIC_*`.

---

## Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start dev server at `localhost:3000` |
| `npm run build` | Production build |
| `npm run start` | Start production server (after build) |
| `npm run lint` | Run ESLint |
| `npm run type-check` | Run TypeScript compiler (no emit) |
| `npm test` | Run Vitest suites |
| `npm run db:migrate` | Apply pending Drizzle migrations |
| `npm run db:generate` | Generate a migration from schema changes |
| `npm run db:seed` | Seed sample data (SEED_DATABASE=true) |

---

## Routes

| Route | Description |
|---|---|
| `/` | Homepage — featured venues, stats, city explorer, blogs |
| `/venues` | Browse + filter all venues |
| `/venues/[slug]` | Venue detail with photos, reviews, book CTA |
| `/[city]` | City landing page (noindex until real inventory exists) |
| `/booking/[venueId]?leadId=…` | Review quote → direct-to-host UPI advance → submit UTR; host confirms receipt and booking |
| `/blog` · `/blog/[slug]` · `/blog/write` | Blog listing, article, write studio |
| `/guest` · `/user/bookings` | Guest dashboard — my bookings |
| `/host` · `/host/listings` · `/host/bookings` | Host portal |
| `/host/quote/[leadId]` | Host quote gateway (authenticated owner check) |
| `/admin/*` | Admin CRM (server-verified admin role) |
| `/preferences` · `/notification` | User preferences & notification center |
| `/contact`, `/help-center`, `/announcements` | Support pages |
| `/terms`, `/privacy`, `/security-policy` | Legal & security pages |
| `/feed.xml`, `/sitemap.xml`, `/robots.txt` | SEO endpoints |

### API routes

| Endpoint | Auth | Purpose |
|---|---|---|
| `GET /api/venues` · `GET /api/venues/[id]` | public | Published venues (public column projection only) |
| `GET /api/bookings?role=guest\|host` | session; host role required for host view | Caller's bookings (separate guest/host projections) |
| `GET /api/notifications` | session | Caller's notifications |
| `GET /api/booking-context?venueId&leadId` | session+owner | Checkout data (IDOR-protected) |
| `GET /api/host/listings` | session + host/admin role | Host-owned venue listings |
| `PATCH /api/host/listings` | session + host/admin role + same-origin | Atomic host-owned gallery/cover updates with audit record |
| `GET /api/host/quote-context?leadId` | session + host/admin role + owner predicate | Minimal quote workspace projection |
| `GET /api/admin/leads` (GET/PATCH) | admin | Lead CRM |
| `POST /api/ai-chat` | public + distributed rate limit | Civi AI concierge (tool-calling; public listing data only) |
| `POST /api/agent-search` | public + distributed rate limit | Agentic venue search over published/claimed inventory |
| `POST /api/enhance-listing` · `/api/verify-blog` · `/api/analyze-image` | authenticated session + fail-closed limits | AI utilities (server-side Groq; model output is schema-validated) |
| `POST /api/contact` | public + rate limit | Contact form (Resend, HTML-escaped) |
| `POST /api/log-error` | public + rate limit | Frontend error sink |
| `GET /api/health` | public | Liveness + DB readiness report |
| `GET /api/seo/index-all` | Vercel Cron `Authorization: Bearer CRON_SECRET` | IndexNow submission for public, claimed/published content |
| `GET /api/cron/retention` | Vercel Cron `Authorization: Bearer CRON_SECRET` | Purges diagnostic error logs older than 30 days; preserves audit and financial evidence |
| `GET /api/cron/auto-blog` | bearer `CRON_SECRET`; not scheduled | Creates a pending editorial draft; never auto-publishes |
| `GET /api/cron/runPipeline` · `/api/scraper/fuel-pump` | bearer `CRON_SECRET`; paused | Returns `503`; no discovery, scraping, AI enrichment or writes while provider approval is pending |

---

## Architecture

### High-level data flow

```
 ┌──────────────┐   Supabase Auth   ┌──────────────────┐
 │   Browser    │ ─────────────────▶│  Supabase Auth   │
 │ (Next.js UI) │◀— session cookie —│  (Google/OTP)    │
 └──────┬───────┘                   └──────────────────┘
        │
        │ Server Actions / API routes (identity from verified JWT)
        ▼
 ┌──────────────────┐  centralized authz  ┌──────────────┐
 │  Next.js Server  │ ───────────────────▶│ Drizzle ORM  │
 │  (App Router)    │                     └──────┬───────┘
 └────┬─────┬───────┘                            ▼
      │     │                          ┌──────────────────┐
      │     └─ Email (Resend) / SMS    │ Supabase Postgres│
      │        (Fast2SMS)              │ (+ RLS policies) │
      ▼                                └──────────────────┘
 ┌──────────────┐   AI inference   ┌──────────┐
 │  Cloudinary  │                  │   Groq   │
 │  (uploads)   │                  │   LLM    │
 └──────────────┘                  └──────────┘
```

### Core principles

1. **One source of truth**: Supabase Postgres owns all application data; Supabase Auth owns identity. There is no second database.
2. **Identity is never client-authoritative**: every privileged operation derives the actor from the verified session (`requireAuth()` → verified HS256 JWT). Client-supplied UIDs are treated as untrusted data at most.
3. **Server-side authorization**: ownership and role checks run server-side on every mutation; page-level gating is UX only.
4. **Database-enforced invariants**: double-booking is prevented by a partial unique index (`bookings_active_slot_unique`), not just app checks; UTR ledger rows are immutable — a submitted UTR is burned forever.
5. **Zero commission, always**: `platformFee = 0` in every booking row; guests pay hosts directly via UPI; the host manually verifies each payment.

---

## Security Model

- **Authentication** — Supabase Auth (Google OAuth + email OTP). Sessions are HS256 JWTs verified server-side with `SUPABASE_JWT_SECRET` via `jose` on every privileged call (`lib/auth.ts`) and at the edge for protected route groups (`proxy.ts` + `lib/edgeAuth.ts`).
- **Roles** — `customer` / `host` / `admin`, stored in Supabase `app_metadata.role` (writable only with the service-role key). `ADMIN_EMAIL` is a documented break-glass bootstrap; it cannot be revoked via the API.
- **Authorization** — centralized `requireAuth` / `requireAdmin` / `requireHostOrAdmin`; ownership re-verified per record (e.g. `booking.ownerUid === caller.uid`).
- **Booking integrity** — atomic transactions with `SELECT … FOR UPDATE` row locks; a partial unique index makes double-booking impossible at the DB level; UTR replay is prevented by an immutable ledger.
- **XSS** — user HTML is sanitized server-side at write time (`lib/sanitizeServer.ts`, isomorphic-dompurify allowlist) and again at render time (`lib/sanitize.tsx`, DOMPurify). JSON-LD is generated from trusted data only.
- **SSRF** — all outbound scrapes pass `lib/safeUrl.ts` (protocol allowlist, private-range blocking, size caps, redirect caps).
- **Rate limiting** — distributed, Postgres-backed (`rate_limits` table), with HMAC-digested caller keys and route-specific user/IP quotas. High-cost AI and mutation routes fail closed if the limiter is unavailable.
- **Secrets** — service-role key, JWT secret, Groq/Resend/Fast2SMS keys are server-only (`server-only` imports enforced at build time).
- **RLS and grants** — migrations enable RLS; migration `0011` additionally revokes direct `anon`/`authenticated` PostgREST table, column, sequence and function privileges and installs restrictive deny policies. The migration is in this branch; production application must be verified from Supabase migration history and effective grants before claiming it is live.
- **Audit** — privileged actions append to `audit_log` / `moderation_logs`.

---

## Deployment

The repository contains a Vercel deployment configuration. Verify the active production deployment and branch protection in Vercel/GitHub before relying on automatic release. The current branch `vercel.json` schedules exactly two daily jobs (UTC):

| Path | Schedule | Job |
|---|---|---|
| `/api/cron/retention` | `0 4 * * *` UTC | Delete diagnostic `error_logs` older than 30 days; preserve audit/booking/UTR evidence |
| `/api/seo/index-all` | `0 14 * * *` UTC | Submit public static, claimed/published venue, published blog, and inventory-backed city URLs to IndexNow |

The legacy scraper and lead pipeline are deliberately paused and are not scheduled.
Auto-blog is also unscheduled; when invoked with the cron bearer it queues a
`pending` draft for human review and never publishes automatically. Vercel
automatically sends `Authorization: Bearer $CRON_SECRET` when the project
environment variable is configured.

### Crawl-budget discipline (the Airbnb pattern)

`robots.txt` seals every dashboard, checkout, and capability-URL surface
(`/guest`, `/host/*` CRM pages, `/booking/*`, `/track/*`, `/preferences`,
`/notification`, `/auth/*`) from **all** bot families — search, AI search, AI
training, and social previewers — while the public pages (`/`, `/venues/*`,
`/blog/*`, `/about`, `/host` acquisition landing) stay open. JSON-LD follows
the single-definition rule: the `Organization` + `WebSite` entities are
emitted once per page by the root layout; page-level graphs reference them
by `@id` and contain only their unique entities. Structured data never
fabricates ratings (only real guest reviews), opening hours, return policies,
or dataset signals. When total sitemap URLs approach ~5,000, switch to the
sharded master-index pattern documented in `app/sitemap.ts`.

For environment setup see **[docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md)** and the authoritative **[docs/DATABASE.md](./docs/DATABASE.md)**. `docs/POSTGRES.md` is retained only as an archived, superseded Firebase/Neon migration note.

---

## Contributing

Contributions are welcome! Whether it's bug fixes, new features, docs, or tests:

1. Fork the repo
2. Create a feature branch (`git checkout -b feat/your-feature`)
3. Commit using clear messages (e.g. `feat: add map view to venues`)
4. Run `npm run lint && npm run type-check && npm test` before pushing
5. Open a Pull Request describing the change and motivation

---

## License

This project does not currently declare a license. All rights reserved by the author. If you'd like to use or contribute, please contact the maintainer.

---

## Contact

- **Founder:** Abhijeet Jain
- **Email:** [therealabhijeetjain@gmail.com](mailto:therealabhijeetjain@gmail.com) · [citiviser@gmail.com](mailto:citiviser@gmail.com)
- **Twitter/X:** [@AbhijeetJain108](https://twitter.com/AbhijeetJain108)
- **LinkedIn:** [in/citiviser](https://www.linkedin.com/in/citiviser)
- **Instagram:** [@citiviser](https://instagram.com/citiviser)
