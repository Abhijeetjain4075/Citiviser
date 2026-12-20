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
| `validate` | `npm audit` gates, unit tests **with coverage thresholds**, lint, type-check, production build. |
| `migration-contract` | Migrations 0007–0010 behave correctly on PostgreSQL **16 and 17** (idempotent replay, orphan preflight abort, grant revocation). |
| `schema-replay` | Every committed migration replays on a disposable PG16 twice, then the schema is asserted: 18 ledger rows, 15 tables, RLS on `users`/`venues`, restrictive deny policies, zero `anon`/`authenticated` grants, `service_role` preserved. Then runs the database-backed invariant suite. |
| `e2e` | The **entire** Playwright suite (7 spec files) against a bootstrapped, migrated and **seeded** PostgreSQL plus the local Supabase-Auth stub: smoke and 404/redirect contracts, axe-core accessibility, device matrix, real JWT verification (customer vs admin, forged and expired tokens, `public.users` mirror), anonymous lead submission, and the quoted-lead → UTR booking write. It gates every push to `main` and every pull request. |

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

# Full browser suite (no Supabase project, no secrets, no network)
npm run db:bootstrap && npm run db:migrate && npm run db:seed
node test/support/supabase-auth-stub.mjs &
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 npm run build
npm run start -- -p 3000 &
E2E_AUTH_STUB=1 E2E_AUTH_STUB_KEYS=/tmp/citiviser-auth-stub-keys.json \
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 DATABASE_URL=... \
  PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test
```

`tests/e2e/lead-booking.spec.ts` creates its own published, host-owned venue
fixture (the seed only ships `pending`, unclaimed listings), submits a real
anonymous inquiry through `/inquire`, drives a host-quoted lead through
`/booking` to a UTR submission, and asserts the resulting `leads`, `bookings`
and `utr_ledger` rows — including that replaying a burned UTR is refused. It is
skipped automatically when `DATABASE_URL`, `E2E_AUTH_STUB` or the stub keys are
absent, so the suite stays read-only against a deployed URL.

### Why those tests exist: a dead transaction helper

The suite found that **every** `dbAtomic()` call threw
`TypeError: Cannot read properties of undefined (reading 'parsers')` before
running a single statement. `db/transaction.ts` wrapped postgres-js'
`sql.begin()` callback with `drizzle(txSql)`, but a postgres-js
`TransactionSql` exposes no `.options`, and drizzle-orm's postgres-js driver
reads `client.options.parsers` when constructing a database over a client.
Lead submission, UTR submission, host quotes, cancellations and claim review
all use that helper, so the revenue path was unreachable in production while
unit tests (which mock the database) stayed green. It now delegates to
`db.transaction()`, which reuses the pooled connection and the configured
dialect/session. Verified by a rollback probe against PG16 and by the two
lead/booking e2e tests above writing real rows.

## 4. Measured baseline (single Node process, local PG16)

`npx autocannon -c 50 -d 8` against `next start`, 5 published venues:

| Route | Concurrency | Requests/sec | p50 | p99 | Errors / non-2xx |
|---|---|---|---|---|---|
| `/` | 50 | 753 (675-757 across runs) | 60-70 ms | 139-147 ms | 0 / 0 |
| `/` | 100 | 757 | 129 ms | 208 ms | 0 / 0 |
| `/venues` | 1 | 165 | 5 ms | 13 ms | 0 / 0 |
| `/venues` | 10 | 195 | 50 ms | 85 ms | 0 / 0 |
| `/venues` | 50 | 182 | 255 ms | 593 ms | 0 / 0 |

### Why the homepage changed (profile first, then fix)

Before the fix, `/` was `force-dynamic` and served 76 req/s at p50 601 ms / p99
1201 ms. Profiling showed the cause was not the database: a query is 0.5-2 ms and
an uncontended request was 10-16 ms of wall time, so ~12 ms per request is
CPU-bound React rendering of the 125 KB landing page (listings, journal, three
JSON-LD graphs). That cost was paid once per visitor, and 50 concurrent clients
saturated one core, which is where the 600 ms p50 came from.

The page reads no cookies, headers or search params, so it holds no per-user
state. It now uses `revalidate = 60` (Vercel ISR): rendered once per minute and
served from the cache in between (`x-nextjs-cache: HIT`,
`s-maxage=60, stale-while-revalidate`). Measured TTFB on a cache hit is 2.6-3.3 ms
versus 10-16 ms when rendering.

Staleness is bounded and verified: editing a venue in the database leaves the
cached page unchanged, the first request after the 60 s window answers `STALE`
while regenerating in the background, and the next request is a `HIT` with the
new content. Per-user surfaces (guest, host, admin, booking, quote) remain
request-time dynamic.

Publishing is no longer delayed by the window: the admin approve action and the
`updateVenueStatus` server action both call `revalidatePath("/")`. Verified on a
running server by approving a pending venue in `/admin` as an admin session and
polling `/`: the new listing was in the HTML **604 ms** after the click, with no
60-second wait.

### `/venues` (dynamic by design; profiled at production row counts)

`/venues` genuinely varies per request: it reads `searchParams` (`city`,
`category`, `q`) and the `x-vercel-ip-city` header for the default city, so
caching would serve one visitor's city heading to another. It stays
`force-dynamic`. Two defects were found and fixed by profiling it at a
realistic size rather than at the five-venue seed.

**It was shipping host PII to anonymous visitors.** The page selected whole
`public.venues` rows and handed them to a client component, so every `/venues`
response contained `owner_email`, `owner_phone`, `host_upi_id` and `owner_uid`
for 100 hosts — the same disclosure the public API routes already projected
away from. It now reads `PUBLIC_DIRECTORY_COLUMNS` (`db/repo/venues.ts`), the
exact set a card and the filter engine use. Verified on a running server: all
four strings occur **0** times in the response while cards still render, and
payload with 100 listings dropped from 178,913 to 143,837 bytes (18,382 →
16,890 gzipped). `db/repo/publicProjection.test.ts` fails if a host-contact,
payment or SEO column is added back.

**The listing query was O(table), not O(limit).** With 200,003 venues
(120,000 published and claimed), PostgreSQL chose a parallel sequential scan
plus top-N sort for the directory shape, because `deleted_at IS NULL AND
owner_uid IS NOT NULL` is estimated at ~60% selectivity and that makes scanning
the table look cheaper than walking the ordered index. `EXPLAIN (ANALYZE)` on
the same table:

| Query | Without the partial index | With it |
|---|---|---|
| homepage, `LIMIT 16` | parallel seq scan + top-N sort, **71.2 ms** | index scan, **0.18 ms** |
| `/venues`, `LIMIT 100` | parallel seq scan + top-N sort, **56.2-62.1 ms** | index scan, **0.15-0.20 ms** |
| sitemap/IndexNow slugs, `LIMIT 2500` | sort over the whole table | index scan, **2.0 ms** |

Migration `0011_public_directory_index` adds
`venues_public_directory_idx`, a partial index on `(created_at DESC)` whose
predicate is exactly the directory predicate, so every entry qualifies and the
ordered walk can stop at the limit. It holds only live published, claimed rows:
1.7 MB for 120,000 of them.

**It deploys safely against a large live table.** The file is marked
`-- migrate:non-transactional`, and `db/migrator.ts` runs each statement chunk
on an autocommit connection, so the index is built with `CREATE INDEX
CONCURRENTLY`: SHARE UPDATE EXCLUSIVE instead of SHARE, and INSERT/UPDATE/DELETE
on `venues` keep running for the whole build. The runner keeps drizzle-orm's
bookkeeping exactly (`drizzle.__drizzle_migrations`, SHA-256 of the file,
journal `when` as `created_at`), and `db/migrator.test.ts` fails if either hash
or timestamp drifts, so an existing production database continues from 0010
without replaying anything. A failed or cancelled concurrent build leaves an
invalid index; the migration's first statement drops that shell (only when
`indisvalid = false`) so the rebuild cannot be skipped by `IF NOT EXISTS`, and
CI's `schema-replay` job asserts `indisvalid` after a from-zero replay.

Measured on 400,003 venues (133,333 published and claimed) with four concurrent
writers inserting into `venues` (18 s each run):

| Build | Wall time | Inserts | p50 | p99 | Inserts > 100 ms |
|---|---|---|---|---|---|
| `CREATE INDEX CONCURRENTLY` (via `npm run db:migrate`) | 1,526 ms | 60,630 | 0.6 ms | 38 ms | **0** |
| plain `CREATE INDEX` (old behaviour) | 292 ms | 56,280 | 0.7 ms | 38 ms | **4** (max 191.9 ms) |

The plain build finishes sooner and blocks writes while it does; at this table
size that is a 0.3 s outage, and it grows with the table. The concurrent build
takes longer and blocks nothing. Cancelling a concurrent build mid-flight left
`indisvalid = false`; the next `npm run db:migrate` dropped the shell and
rebuilt to `valid = true, ready = true`, with the directory query planning to an
`Index Scan` (0.087 ms at LIMIT 16).

End-to-end A/B — one server, same data, same build, index dropped then
restored (`autocannon -d 6`, 0 errors and 0 non-2xx in every run):

| `/venues` | no index | with index |
|---|---|---|
| c1 | 8 req/s, p50 109 ms, p99 201 ms | **83 req/s**, p50 10 ms, p99 24 ms |
| c10 | 8 req/s, p50 1191 ms, p99 1809 ms | **94 req/s**, p50 104 ms, p99 161 ms |
| c50 | 8 req/s, p50 3283 ms, p99 5982 ms | **86 req/s**, p50 533 ms, p99 828 ms |

Read the earlier 165-195 req/s figures for `/venues` with care: those were
measured with **five** venues in the database, so the page rendered five cards,
whereas the numbers above render 100 listings (144 KB) — the realistic
directory payload. Rendering and serialising, not the query, are now the
ceiling, which is why the remaining options are unchanged and lower value:

1. Leave it (current state). 86 req/s per instance at 100 listings, scaling
   horizontally; p99 828 ms at 50 concurrent clients.
2. Cache the catalogue query (`unstable_cache` + a `venues` tag). Worth almost
   nothing now — the query is 0.15 ms — and it adds an invalidation path that
   must stay correct on publish.
3. Drop geo personalisation so bare `/venues` is deterministic, then ISR it and
   keep `?city=`/`?category=` dynamic. That removes the preselected city, a
   product decision, not a performance one.

Treat these numbers as a regression baseline, not a capacity promise.

### Production-scale baseline (200,003 venues)

§4 was captured on the five-venue seed. Re-measured on a production-shaped
dataset — 200,003 venues (120,000 published and claimed, 40,000 pending,
40,000 unclaimed scrapes), 20,000 leads, 20,000 bookings (8,000 confirmed),
36 users, 135 MB in `venues` — against one Node process with the partial index
in place:

| Route | Concurrency | Requests/sec | p50 | p99 | Errors / non-2xx |
|---|---|---|---|---|---|
| `/` (ISR, 16 listings) | 50 | 345 | 137 ms | 281 ms | 0 / 0 |
| `/` (ISR, 16 listings) | 100 | 298 | 295 ms | 615 ms | 0 / 0 |
| `/venues` (100 listings) | 1 | 83 | 10 ms | 24 ms | 0 / 0 |
| `/venues` (100 listings) | 10 | 94 | 104 ms | 161 ms | 0 / 0 |
| `/venues` (100 listings) | 50 | 86 | 533 ms | 828 ms | 0 / 0 |
| `/api/venues` (JSON, 12 rows) | 10 | 434 | 21 ms | 51 ms | 0 / 0 |

The homepage reads lower than §4's 675-757 req/s because this run renders 16
listings instead of 5 (bigger payload) on a different sandbox instance; the
cache behaviour itself is unchanged (`x-nextjs-cache: HIT`,
`s-maxage=60, stale-while-revalidate`). At 100 concurrent clients one core is
saturated, which is precisely what `revalidate = 60` keeps off the hot path for
every visitor after the first of each minute.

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

## 7. Capacity: what one instance serves, and what millions of readers need

Peak traffic is absorbed in three layers, in this order: the CDN, the render
cache, and only then the database. A request that never reaches a function
costs nothing, so the work is to push every public page into the first layer.

### What is cached now

| Surface | Mode | Per-request cost |
|---|---|---|
| `/` | ISR 60s | one render per minute, then cache hit |
| `/blog/[slug]` | **ISR 300s** | one render per article per 5 min |
| `/venues/[slug]` | **ISR 300s** | one render per listing per 5 min; 200 newest prerendered |
| `/[city]` | **ISR 300s** | one render per city hub per 5 min; target cities prerendered |
| `/announcements` | **ISR 300s** | one render per 5 min |
| `/sitemap.xml` | **ISR 600s** | 3 bounded projection reads per 10 min |
| `/feed.xml`, `/atom.xml` | **ISR 600s** | 2 bounded reads per 10 min, not per poll |
| `/venues` | dynamic | 1 read + 144 KB render (geo city is per-request) |
| `/blog` | dynamic | 1 read (`?category=`) |
| `/api/*` | dynamic, `no-store` | 1 read each |

Every cached surface above is dropped by the write that changes it:
`lib/revalidateVenue.ts` invalidates the listing, its city hub and `/venues`
after a publish, status change or claim; the blog and admin actions call
`revalidatePath` for the article, index and feeds. ISR without that pairing
would serve a stale page until the window expired, so the two must be changed
together.

`/blog/[slug]` was the largest gap: it is 122 of the 131 sitemap URLs, and it
was rendering per request because it read request headers and wrote a view
count during the render. The counter now runs client-side
(`components/ViewPing.tsx`, one call per article per session, rate-limited),
so the route is cacheable and article reads no longer write to the database.

### The arithmetic

A cached page costs one render per revalidation window, not one per visitor:

```
function invocations/s  ≈  unique URLs x (1 / revalidate seconds)
                        + uncached requests x (1 - CDN hit ratio)
```

Measured per-instance ceilings (one Node process, production build, 200k
venues, from §4 above):

| Route | Shape | req/s | p99 at 50 clients |
|---|---|---|---|
| `/` | ISR, 16 listings | 345 | 281 ms |
| `/venues` | 100 listings, 144 KB | 86 | 828 ms |
| `/api/venues` | JSON, 12 rows | 434 | 51 ms |

Planning rule: assume **half** of the measured number, then add instances.
`instances = peak req/s ÷ (measured req/s × 0.5)`. These are regression
baselines, not a capacity promise.

### The ladder

| Stage | What is required |
|---|---|
| 10k concurrent | one instance + CDN; current code is enough |
| 100k concurrent | 3–5 instances; connection budget: instances × `DB_POOL_MAX` must fit the pooler |
| 1M concurrent | CDN hit ratio above 90%; read replica for public reads; queue for emails/SMS/AI; image delivery through the image CDN only |
| 10M+ | shard by city, move search to a dedicated index (Postgres full-text stops being enough above ~10M rows), split writes off the read path, multi-region edge cache, per-tenant rate limits |

### What still breaks first, in order

1. **Database connections.** Nothing else matters if the pool is exhausted.
   `DB_POOL_MAX` is per process; the product of instances and pool size must
   stay under the pooler's client limit.
2. **Writes on the hot path.** Bookings, leads, UTR submissions and rate-limit
   rows are writes. They stay on the primary and must go through a queue or a
   bounded retry when the primary is saturated.
3. **Uncached HTML.** `/venues` is 144 KB of HTML per request because geo
   personalisation forces a per-request render. Making bare `/venues`
   deterministic would allow it to be cached like `/blog/[slug]`; the trade-off
   is the preselected city, which is a product decision, not a code one.
   `/blog` is in the same position: `?category=` forces a per-request render.
4. **AI endpoints.** Groq calls are slow and cost money; they already have a
   fail-closed rate limit. Under load they must be queued, not retried inline.

No amount of application code makes one process serve billions of concurrent
readers. What code can do — and now does — is stop doing work per reader when
the answer is identical for every reader. Past that point, capacity comes from
the CDN, more instances, a read replica, and a queue, in that order.
