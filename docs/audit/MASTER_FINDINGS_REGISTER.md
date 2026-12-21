# Citiviser — Master Findings Register

**Created:** 2026-12-21
**Owner:** engineering remediation programme (Prompt 06 reconciliation)
**Scope of this revision:** Prompt 06 public venue/stay visibility and privacy, plus reconciliation of every earlier register. No production data, schema, privilege, deployment or DNS change was made.

## Status vocabulary

| Status | Meaning |
|---|---|
| `OPEN` | Confirmed and not fixed, or not yet investigated. |
| `INVESTIGATING` | Work has started or evidence conflicts; no conclusion yet. |
| `FIXED_UNVERIFIED` | A source change exists, but the required test or environment proof has not run. |
| `VERIFIED_FIXED` | The fix exists and the named regression test or direct check passed in this revision. Production is not implied unless stated. |
| `BLOCKED` | Needs a credential, production access, external owner action or a paid capability that is not available. |
| `OWNER_DECISION_REQUIRED` | The correct policy or product choice must be made by the owner before code can be called correct. |
| `ACCEPTED_RISK` | The owner or programme accepts the residual risk with the recorded reason. |

A finding is never closed because a file changed. It needs the listed regression test or direct evidence. Historical measurements are labelled as historical and are not presented as current facts.

## Programme conventions

- **Prompt 06 scope:** public eligibility, guest-safe projections, metadata/API agreement, discovery leakage, public API limits and cache, AI/MCP public tools, and their tests.
- Findings outside Prompt 06 stay in this register with their own workstream. They are not silently fixed here.
- Publicly discoverable means: `status = published` **and** `verified = true` **and** a non-empty `owner_uid` **and** `deleted_at IS NULL` **and** `listing_type IN ('Venue','Stay')`.
- Pricing is a separate concern. Citiviser is quote-led, so a missing price or price unit does **not** remove a listing from general discovery. Missing price/unit/capacity/rating/availability is `UNKNOWN` (`null`), never `0`, a default unit, or a favourable value. A positive amount **and** a supported unit are required only for price display, price comparison, price filtering, price sorting and any calculation that needs a numeric rate; an unknown price never matches a budget filter.
- `verified` means only the human verification review recorded by the current admin action (`setVenueVerified`, written reason >= 8 characters, transactional audit entry). The register does not infer a review from publication, owner presence, a non-null UID or AI text.
- Production inventory remains unchanged. Suppression is the correct result when evidence is missing.

## Evidence baseline for this revision

| Check | Command | Result |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | exit 0 |
| Unit/integration suite | `npx vitest run` | exit 0; 85 files passed, 3 skipped; **687 tests passed, 20 skipped** |
| Production build | `npm run build` | exit 0 |
| Focused cache test | `npx vitest run lib/revalidateVenue.test.ts` | 2/2 passed |
| Deno MCP checks | `deno fmt --check`, `deno lint`, `deno check --frozen`, `deno test --frozen` (Deno 2.9.8) | exit 0; **57 tests passed, 0 failed** (run locally after the review) |
| Browser E2E | Playwright | **not run** (no browser/staging) |
| Live production DB | read-only query | **not available** (connected Supabase accounts returned 403; no `DATABASE_URL`) |

The live inventory facts below are quoted from `EXTERNAL_SUPABASE_LIVE_AUDIT_2026-12-21.md` and labelled **not re-measured**.

---

## Part 1 — Prompt 06: public venue/stay visibility and privacy

| ID | Source | Original finding and exact evidence | Current independent verification | Severity | Root cause | Affected components/files | Correct workstream | Implemented correction | Regression test | Verification evidence | Residual risk | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| P06-01 | Agent Prompt 06 inspection; PR #120 diff | Public directory reads selected full venue rows. `listVenues({status:"published"})` used `select()` with no column list, so `ownerUid`, `ownerEmail`, `ownerPhone`, `address`, `pincode`, `kyc` and moderation fields existed in the row object passed toward public pages. | Re-read `db/repo/venues.ts` on 2026-12-21. Public reads now use `PUBLIC_VENUE_COLUMNS` / `PUBLIC_VENUE_DETAIL_COLUMNS`; no public route selects `ownerUid`, contact or address fields. | S1 | Public UI reused the host/admin repository query instead of a public projection. | `db/repo/venues.ts`, `app/venues/page.tsx`, `app/page.tsx`, `app/[city]/page.tsx` | Prompt 06 | Added explicit public projections and routed every public read through them. | `db/repo/publicProjection.test.ts`; `db/repo/venues.public.test.ts`; API/feed/sitemap tests | `npx vitest run` 679 pass; `tsc` 0; `build` 0 | No live HTML/RSC capture was possible. A future field addition must be added to the projection test allowlist, not to `select()`. | `VERIFIED_FIXED` |
| P06-02 | Agent Prompt 06; external repo audit | Public eligibility was publication + owner only. `verified` and listing type were not part of the shared directory predicate, so an unverified or unsupported row could appear in public inventory. | Source re-read. One predicate `publicVenueConditions()` now enforces published + verified + owner + not deleted + Venue/Stay. `lib/venueVisibility.isPublicVenueEligible` mirrors it. A reviewer correction removed the earlier price requirement from discovery, because the marketplace is quote-led. | S1 | Visibility was duplicated per surface and drifted. | `db/repo/venues.ts`, `lib/venueVisibility.ts`, homepage, directory, city, detail | Prompt 06 | One SQL predicate and one JS mirror; all public channels call the repository. | `lib/venueVisibility.test.ts` full truth table; `db/repo/publicProjection.test.ts` | 687 pass; tsc/build 0 | Production rows were not changed, so the live count remains governed by real evidence. | `VERIFIED_FIXED` |
| P06-03 | Agent Prompt 06 | Detail page treated a listing as bookable when `price >= 500` and owner existed; it did not require `verified`, listing type or a known price unit. Claim pages could show Offer schema and a booking widget. | Re-read `app/venues/[slug]/page.tsx`. Bookable now requires the canonical detail predicate; otherwise the page is a noindex claim page with no Offer and no widget. | S1 | Booking eligibility was a second, page-local policy. | `app/venues/[slug]/page.tsx`, `lib/publicDetailResources.ts`, `lib/venueVisibility.ts` | Prompt 06 | Canonical detail gate; claim pages render no price/Offer. | `lib/publicDetailResources.test.ts`; `lib/venueVisibility.test.ts` | 679 pass; build 0 | The claim-page wording assumes ownerless legacy rows, which is the only non-eligible public detail row the repository returns. | `VERIFIED_FIXED` |
| P06-04 | Agent Prompt 06 | Public list and detail APIs re-implemented filters independently. `/api/venues` and `/api/venues/[id]` could disagree with the HTML page and with each other. | Re-read both routes. They call `listPublicVenues` / `getPublicVenueById`; same predicate and projection. | S1 | Two policies and two projections in API code. | `app/api/venues/route.ts`, `app/api/venues/[id]/route.ts` | Prompt 06 | Routes now use the canonical repository only. | `app/api/venues/route.test.ts`; `app/api/venues/[id]/route.test.ts` | 679 pass | None known. | `VERIFIED_FIXED` |
| P06-05 | Agent Prompt 06 | Sitemap, RSS, Atom and IndexNow listed publication + owner rows without requiring verification or complete booking data, so suppressed listings could be indexed. | Re-read `app/sitemap.ts`, `app/atom.xml/route.ts`, `app/feed.xml/route.ts`, `app/api/seo/index-all/route.ts`. All call `listPublicVenueSlugs` / `listPublicVenueSitemapEntries`. | S1 | Discovery channels reused `listPublishedVenue*` helpers with a weaker filter. | Same files plus `db/repo/venues.ts` | Prompt 06 | Removed weaker helpers; discovery uses the canonical projection. | `app/sitemap.test.ts`; `app/atom.xml/route.test.ts`; `app/feed.xml/route.test.ts` | 679 pass; build 0 | Search-engine caches can retain old URLs until recrawl; removal is now requested through `noindex`/404 and revalidation. | `VERIFIED_FIXED` |
| P06-06 | Agent Prompt 06 | Agent search and AI concierge used full rows and publication/owner filters. They could expose private fields and could invent `rating: 0` / `bookingCount: 0` for unknown data. | Re-read `app/api/agent-search/route.ts`, `app/api/ai-chat/route.ts`, `lib/groq.ts`. Both use public projections; `VenueContext` price/capacity/rating/bookingCount are nullable and no zero default remains. | S1 | AI retrieval reused the internal repository and non-null view types. | Same files, `lib/groq.ts` | Prompt 06 | Canonical public list/detail + nullable facts + explicit unknown note. | `lib/venueVisibility.test.ts`; `lib/groq.price-suggestion.test.ts`; static route inspection | 679 pass; tsc 0 | Model output is not a security boundary; the prompt receives only guest-safe rows, but model paraphrasing is not tested for every phrasing. | `VERIFIED_FIXED` |
| P06-07 | Agent Prompt 06 | MCP public tools searched/detailed venues with publication only, and media/availability did not require listing type. | Re-read `supabase/functions/mcp/domain.ts` and `index.ts`. Added `isPublicVenueRowEligible`; search/detail/media/availability gate on the listing type, and a max-price filter still excludes an unknown price. Price and unit are not eligibility facts (quote-led); the stored unit is reported verbatim and never inferred. | S1 | Deno edge function had its own public policy. | `supabase/functions/mcp/domain.ts`, `index.ts` | Prompt 06 | Shared row-level MCP eligibility helper. | `supabase/functions/mcp/domain_test.ts` additions | Deno 2.9.8: fmt/lint/check/test exit 0, 57 passed | The MCP deployment was not changed; the repository source is fixed only. | `VERIFIED_FIXED` |
| P06-08 | Agent Prompt 06 | Missing or blank price rendered as `₹0`; missing price unit rendered as `/day`. | Re-read `lib/pricing.ts`, `components/VenueCard.tsx`, `app/venues/[slug]/page.tsx`, `components/RecentlyViewedBar.tsx`, `app/inquire/[venueId]/page.tsx`. Unknown price shows "Price on request" and no unit; units come from `getPriceUnitLabel`. | S2 | Numeric coercion and a hard-coded display default. | Pricing helper and public cards/detail/recent/inquiry | Prompt 06 | `parsePublicPrice` returns `null`; UI renders unknown explicitly; unit is required before a rate is shown. | `lib/pricing.test.ts` (33 tests) | 679 pass; tsc 0 | Old `localStorage` entries are treated as unknown unless they carry a valid unit. | `VERIFIED_FIXED` |
| P06-09 | Agent Prompt 06 | Directory budget filter treated an unknown price as a match at the maximum slider position (`maxBudget >= 500000` returned true without a price check). | Re-read `app/venues/VenuesClient.tsx`. An active budget filter now requires a known positive price; "Any Price" is not a price filter, so quote-led listings stay visible. Price sorting places an unknown price last in both directions. | S2 | Client filter defaulted unknown to favourable. | `app/venues/VenuesClient.tsx` | Prompt 06 | Unknown/zero price never matches a budget filter and never ranks as a rate. | Directory/API tests; `lib/pricing.test.ts`; `lib/venueVisibility.test.ts` | 687 pass | No browser interaction test was run. | `VERIFIED_FIXED` |
| P06-10 | Agent Prompt 06 | "Verified only" filter used `status === "published"`, not the `verified` flag. | Re-read `VenuesClient`. Filter uses `v.verified === true`. | S2 | Status and trust flag were conflated. | `app/venues/VenuesClient.tsx` | Prompt 06 | Filter reads the real flag. | Directory tests | 679 pass | None known. | `VERIFIED_FIXED` |
| P06-11 | Agent Prompt 06 | Detail metadata/structured data could describe a listing that the API did not expose, and claim pages could be indexed. | Re-read detail page. `generateMetadata` uses the same canonical lookup; non-bookable returns `robots: noindex, nofollow`; `SchemaBuilder` is not rendered for claim pages. | S1 | Metadata and page used separate conditions. | `app/venues/[slug]/page.tsx` | Prompt 06 | Same gate for metadata, page and schema; claim page noindex. | `lib/publicDetailResources.test.ts`; detail page/API tests | 679 pass; build 0 | No live crawl inspection. | `VERIFIED_FIXED` |
| P06-12 | Agent Prompt 06; external live audit | `verified` may be a stored boolean without a retrievable review record. The predicate cannot distinguish a genuine documented review from a legacy flag. Live audit reports 0 verified host-owned rows out of 90, so current public inventory is empty. | Source read: admin verify requires a reason ≥8 chars and writes a transactional audit entry, but historical rows have no per-row evidence proof. No live query is available to inspect each flag. | S1 | Trust was stored as a mutable flag, not derived from immutable review evidence. | `app/actions/venue.ts`, `db/repo/venues.ts`, `lib/venueVisibility.ts` | Prompt 06 / future verification-evidence workstream | Predicate fails closed on `verified != true`; public inventory shows nothing when evidence is absent. | Truth table covers `verified` false; no test can prove a historical human review occurred. | Live count not re-measured; external audit says 0 verified. | A row could still carry `verified=true` without a durable evidence trail. Product must define the evidence record before any listing is verified. | `OWNER_DECISION_REQUIRED` |
| P06-13 | Agent Prompt 06 | Detail RSC could serialize owner IDs or other private fields through broad row props. | Grep of public route files found `ownerUid` only inside `lib/venueVisibility.ts` (predicate), not in page/API payloads. Detail page builds small client props and does not pass the row. | S1 | Passing repository rows into client components. | Detail page, cards, AI context | Prompt 06 | Explicit client view models; projection excludes private fields. | `db/repo/publicProjection.test.ts`; detail page tests | 679 pass; build 0 | No HTML/RSC byte capture was possible. | `VERIFIED_FIXED` |
| P06-14 | Agent Prompt 06 | A publish, unpublish, verify or price edit did not invalidate homepage, sitemap, RSS or Atom caches; a suppressed listing could remain discoverable for the revalidation window. | Re-read `lib/revalidateVenue.ts`. It now invalidates detail, city, `/`, `/venues`, `/sitemap.xml`, `/feed.xml`, `/atom.xml`. | S2 | Cache invalidation covered only two routes. | `lib/revalidateVenue.ts`, venue actions | Prompt 06 | Central invalidation for every cached public surface. | `lib/revalidateVenue.test.ts` (2 tests) | 2/2 pass; full 679 pass | API routes are `force-dynamic`; no CDN purge outside Next was tested. | `VERIFIED_FIXED` |
| P06-15 | External live audit 2026-12-21 (not re-measured) | Suppressed inventory: 90 venue rows, 89 published, 0 verified host-owned, all `price_unit` null, no positive numeric price. The correct public count is therefore zero, not 89. | Re-read the external audit and current predicate. No production query was possible (403 / no `DATABASE_URL`). `scripts/public-visibility-inventory.mjs` exists to produce aggregate counts with a read-only URL. | S1 (business truth) | Publication and trust are separate facts; the site previously counted publication as inventory. | `scripts/public-visibility-inventory.mjs`, homepage stats, directory | Prompt 06 + data owner | Site now shows the canonical zero rather than a false count. No sample rows were inserted. | Predicate/API empty-result tests | External audit facts cited, not re-measured | The owner must supply genuine verified host-owned listings before the catalogue can be non-empty. Price is not a blocker; verification evidence is. | `BLOCKED` |
| P06-16 | PR #120 review | Draft PR #120 (`fix/public-venue-verification-boundary-2026-11-11`, head `ddfe867`) contains 28 changed files, 68 commits, +1018/−370, with useful `lib/venueVisibility.ts`, `lib/pricing.ts`, truth-table and API tests. CI runs 43063646104 and 43061345378 failed before runner assignment (`runner_id=0`, no logs). | Re-read PR metadata and files. The good helpers and test intent were ported/adapted; the 68-commit branch was not merged. | S3 (process) | Long-lived draft branch and unexecuted CI. | PR #120, current branch | Prompt 06 | Preserved the good work without merging stale history. | Ported tests pass | CI on PR #120 is unprovable | PR #120 remains open; closing/merging is an owner decision. | `BLOCKED` |

### Prompt 06 visibility truth table (implemented)

`lib/venueVisibility.test.ts` checks every combination of:

- `status`: published / pending / rejected / suspended / deleted / unclaimed / blank / undefined (SQLite-free in-memory states)
- `verified`: true / false / null / undefined / "true" / 1
- owner: present / padded / empty / blank / null / undefined / non-string
- `deleted_at`: null / Date / string / undefined
- `listing_type`: Venue / Stay / venue / Other / blank / null / undefined
- `price` and `price_unit`: every value, asserted to have **no** effect on eligibility

A row is public only when every required fact is present and valid. The test does not memoize results, so a stale cache cannot make an ineligible row pass. Separate tests (`hasKnownPublicPrice`, `parsePublicPrice`) cover the price rules used by filters, sorting and calculations. `db/repo/publicProjection.test.ts` asserts the SQL predicate names the five public facts and contains no price condition, and checks the public column allowlist.

### Prompt 06 security scan

Command (public surfaces only):

```
rg -n "ownerUid|ownerEmail|ownerPhone|hostUpiId|owner_uid|owner_email|owner_phone|host_upi_id|pincode|kyc|authorUid" \
  app/page.tsx app/venues app/\[city\]/page.tsx app/sitemap.ts \
  app/atom.xml/route.ts app/feed.xml/route.ts app/api/venues \
  app/api/agent-search/route.ts app/api/ai-chat/route.ts \
  lib/publicDetailResources.ts lib/venueVisibility.ts components/VenueCard.tsx
```

Observed output (2026-12-21): only `lib/venueVisibility.ts` lines 26, 38, 39, 68, 78, 89, all part of the eligibility predicate. **No public route, page, card or API file matched a private host field.**

### Prompt 06 suppressed-property inventory

`scripts/public-visibility-inventory.mjs` produces aggregate-only counts and reason buckets. It was **not executed** because no read-only `DATABASE_URL` is available. The latest external live audit (2026-12-21) reports:

| Fact | Value | Status |
|---|---|---|
| Total venue rows | 90 | Historical external audit, not re-measured |
| `status = published` | 89 | Historical external audit, not re-measured |
| Verified and host-owned | 0 | Historical external audit, not re-measured |
| Positive numeric price | 0 | Historical external audit, not re-measured; informational, not an eligibility fact |
| Non-null `price_unit` | 0 | Historical external audit, not re-measured; informational, not an eligibility fact |
| Canonical eligible inventory | **0** | Follows from the predicate and the facts above |

No production record was changed, deleted, published or verified to produce this inventory.

---

## Part 2 — Carried findings F-001 to F-040 (R-06 register)

Full historical evidence is preserved in `R06_MASTER_FINDINGS_REGISTER.md`. The table below records the same IDs, the current verification in this revision, and the status under the new vocabulary. "Suite" means `npx vitest run` exit 0 with 687 passed / 20 skipped on 2026-12-21 (the earlier 679 count was before the reviewer corrections).

| ID | Source | Original finding and evidence | Current verification | Severity | Root cause | Components | Workstream | Implemented correction | Regression test | Verification evidence | Residual risk | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F-001 | Static audit P0-1 | Unsigned JWT payload trusted for admin. | Re-read proxy/auth path; still uses verified claims. | P0 | Client-trusted identity. | `proxy.ts` | Auth | Verified claims + shared bootstrap helper. | Auth boundary tests | Suite | Depends on JWKS configuration. | `VERIFIED_FIXED` |
| F-002 | Static audit P0-2 | Blog HTML could be stored XSS. | Re-read sanitizer path; no raw HTML sink. | P0 | Raw HTML rendering. | Blog renderer | Security | DOMPurify/ReactMarkdown. | `lib/content.test.ts` | Suite | CSP `unsafe-inline` remains (F-015). | `VERIFIED_FIXED` |
| F-003 | Static audit P0-3 | Session route accepted unsigned token. | Route is a no-op; no acceptance path. | P0 | Client token trust. | `app/api/auth/session` | Auth | Supabase SSR cookie. | Auth tests | Suite | None known. | `VERIFIED_FIXED` |
| F-004 | Static audit P0-4 | Firebase admin proxy threw in production. | No runtime Firebase imports. | P0 | Retired shim. | `lib/firebaseAdmin.ts` | Architecture | Removed. | Sweep | Suite + search | Docs/comments remain. | `VERIFIED_FIXED` |
| F-005 | Static audit P0-5 | TLS verification disabled in HTTP client. | Search finds no `rejectUnauthorized:false`. | P0 | Legacy scraper. | HTTP clients | Security | Safe URL/TLS validation. | `lib/safeUrl` tests | Suite | None known. | `VERIFIED_FIXED` |
| F-006 | Static audit P1-6 | Missing Supabase env crashed pages. | Client fails soft; build without secrets passes. | P1 | Unguarded env use. | Supabase client | Resilience | Null-return degradation. | Build | Build 0 | None known. | `VERIFIED_FIXED` |
| F-007 | Static audit P1-7 | Migration route lost postgres error cause. | Route retired. | P1 | Dead feature. | Legacy route | Architecture | Removed. | None | Search | None. | `VERIFIED_FIXED` |
| F-008 | Static audit P1-8 | DB pages crashed build without `DATABASE_URL`. | Build passes; pages handle failure. | P1 | Eager DB at build. | DB pages | Build | Dynamic/safe fetch. | Build | Build 0 | Empty fallbacks can hide DB failure at runtime. | `VERIFIED_FIXED` |
| F-009 | Static audit P1-9 | `text[]` used for jsonb. | Legacy path retired; schema uses jsonb. | P1 | Legacy migration. | Schema/migration | Architecture | Retired. | Typecheck | tsc 0 | None. | `VERIFIED_FIXED` |
| F-010 | Static audit P1-10 | Sentry optional package broke Turbopack. | Build 0. | P1 | Optional import. | `next.config.mjs` | Build | Integration present. | Build | Build 0 | None. | `VERIFIED_FIXED` |
| F-011 | Static audit P2-11 | AI endpoints lacked quota. | Auth + per-user/IP rate limit present. | P2 | Unbounded AI cost. | AI routes | Cost | `requireApiAuth` + limiter. | Route tests | Suite | Any authenticated user allowed by design. | `VERIFIED_FIXED` |
| F-012 | Static audit P2-12 | Upload validation minimal. | Admin MIME/size checks; unsigned preset remains. | P2 | Client-side validation only. | Admin/Cloudinary | Media | Allowlist + cap. | Admin tests | Suite | Unsigned preset (F-021). | `OPEN` |
| F-013 | Static audit P2-13 | No explicit CSRF origin check on custom APIs. | No exploit found; Server Actions have same-origin checks. | P2 | Framework reliance. | `app/api/**` | Security | Documented. | None | Inspection | Custom mutating routes depend on cookie semantics. | `OPEN` |
| F-014 | Static audit P2-14 | Client read Firebase `user.uid`. | No Firebase runtime imports. | P2 | Legacy client. | About page | Auth | Removed. | Sweep | Search | None. | `VERIFIED_FIXED` |
| F-015 | Static audit P2-15 | CSP uses `unsafe-inline` for scripts. | Header still has it. | P2 | CDN caching/nonce conflict. | `next.config.mjs` | Security | Documented, not changed. | None | Header inspection (historical) | XSS mitigation depends on sanitizer. | `OPEN` |
| F-016 | Static audit P2-16 | Firestore realtime hook. | No Firebase runtime imports. | P2 | Legacy. | `hooks/useRealtime` | Architecture | Removed. | Sweep | Search | None. | `VERIFIED_FIXED` |
| F-017 | Static audit P2-17 | Firebase anonymous sign-in in booking. | Supabase path in use. | P2 | Legacy. | Booking widget | Auth | Removed. | Sweep | Search | None. | `VERIFIED_FIXED` |
| F-018 | Static audit P3-18 | Stale DB/Firebase shims. | Files absent. | P3 | Legacy. | `lib/db.ts` etc. | Hygiene | Removed. | None | Search | None. | `VERIFIED_FIXED` |
| F-019 | Static audit P3-19 | Dead Firebase imports. | No runtime imports. | P3 | Legacy. | 18 client files | Hygiene | Removed. | Sweep | Search | Legacy comments remain. | `VERIFIED_FIXED` |
| F-020 | Static audit P3-20 | Inconsistent API error shapes. | Routes still vary. | P3 | No enforced envelope. | `app/api/**` | API | Helper exists. | None | Inspection | Client must handle shapes. | `OPEN` |
| F-021 | Security audit #3 | Unsigned Cloudinary preset can consume quota. | Preset still unsigned; MIME limit exists. | P1 | Public preset. | Cloudinary | Media/owner | Admin MIME/size only. | Admin tests | Suite | Anyone with preset can upload. | `BLOCKED` |
| F-022 | Security audit #4 | Supabase Auth config unknown (403). | No access restored. | P1 | No owner console. | Supabase Auth | Owner action | None. | None | Historical | Misconfiguration invisible. | `BLOCKED` |
| F-023 | Security audit #5 | DB TLS enforcement unknown. | Not re-checked. | P1 | No console/credential. | Supabase DB | Owner action | None. | None | Historical | Plaintext connection risk if URL lacks SSL. | `BLOCKED` |
| F-024 | Security audit #6 | Network restrictions unknown. | Not re-checked. | P2 | No owner access. | Supabase DB | Owner decision | None. | None | Historical | Broad network exposure possible. | `BLOCKED` |
| F-025 | R-03/R-03A/R-06 | Schema drift: extra columns, type/default diffs, index diffs, duplicate slugs, orphan error logs. | Historical; no live DB access this revision. | P1 | Out-of-band DDL. | `db/migrations`, production schema | DB/DBA | Not changed. | `db/repo/publicProjection.test.ts` covers predicate only | Historical reports | Production/repo do not converge. | `BLOCKED` |
| F-026 | R-03/R-03A | No restorable backup or row-level restore. | No new backup. | P1 | Free plan, no export approval. | Backup scripts | Ops/owner | Fail-closed scripts staged. | `lib/r03aPolicy.test.ts` | 7 tests historical | Data loss unrecoverable. | `BLOCKED` |
| F-027 | R-04/R-05D | Broad anon/auth grants; `0010` pending; platform default ACLs. | No production grant check this revision. | P1 | Default privileges + unapplied migration. | DB roles/ACLs | DB privilege | Staged SQL only. | R-04 replay evidence | Historical | Live grants may remain broad. | `BLOCKED` |
| F-028 | R-05A/R-06 | Admin code exists but production admin access unverified. | No authenticated owner session. | P1 | No production session. | `/admin` | Auth/owner | Guard + status endpoint. | Admin tests | Suite; anonymous 307 historical | Admin may still fail in production. | `BLOCKED` |
| F-029 | R-05B/R-06 | 121/122 Journal covers lack genuine article images. | Placeholder resolver; assets unchanged. | P2 | No rights-cleared assets. | `lib/cover.ts`, Cloudinary | Media/owner | Deterministic placeholders. | `lib/cover.test.ts` | Suite | Editorial quality/rights gap. | `BLOCKED` |
| F-030 | R-06 CI | Dependency audit failed on `css-what` chain. | Overrides present; audit not rerun this revision. | P1 | Transitive advisory. | `package.json` | Dependencies | Pinned overrides. | None | Historical local audit | New advisories can appear. | `FIXED_UNVERIFIED` |
| F-031 | R-06 new | Hard delete rewrote UTR ledger. | Source uses archive + ledger burn. | P1 | Destructive delete. | `db/repo/bookings.ts` | Booking integrity | Archive rules. | `bookings.delete.test.ts` | Suite | Live PG not run. | `VERIFIED_FIXED` |
| F-032 | R-06 new | Admin blog insert used `authorUid:"admin"`. | Uses verified admin UID. | P2 | Fabricated identity. | `app/admin/page.tsx` | Admin | Real UID. | Admin tests | Suite | None known. | `VERIFIED_FIXED` |
| F-033 | R-06 new | Admin queries lacked `deleted_at` filter; price validation weak. | Filters/validation present. | P2 | Query drift. | Admin page | Admin | Added filters/validation. | Admin tests | Suite | UI not browser-tested. | `VERIFIED_FIXED` |
| F-034 | R-06 new | Multi-statement deletes not transactional. | `dbAtomic` used. | P2 | No transaction. | Venue/booking deletes | Booking integrity | Transaction wrapper. | Delete tests | Suite | Live PG not run. | `VERIFIED_FIXED` |
| F-035 | R-06 new | Admin mutations swallowed errors; upload validation weak. | Errors rethrown; MIME/size checks. | P2 | Silent failure. | Admin actions | Admin | Validation + throw. | Admin tests | Suite | Error surfacing depends on Next. | `VERIFIED_FIXED` |
| F-036 | R-06 residual | Bootstrap admin accepts many env names and hard-coded email; verified claim not required. | Re-read `lib/authCookies.ts`; still present. | P2 | Break-glass convenience. | `lib/authCookies.ts` | Auth/owner | Not changed. | Auth tests | Suite | A verified-email account with that address becomes admin. | `OPEN` |
| F-037 | R-06 verification | Local DB/E2E gaps. | Still no Deno/E2E; Vitest ran. | P2 | Environment limits. | Tests | Verification | None. | None | 679 pass | Migrations/E2E unproven locally. | `OPEN` |
| F-038 | R-06 production | Public catalogue empty; 0 venue URLs. | Predicate now makes zero the correct result. | P2 | No verified host inventory. | Public surfaces | Product/data | Honest empty state. | Empty-result tests | Suite | Business launch blocked on data. | `BLOCKED` |
| F-039 | R-06 governance | `main` unprotected; no rulesets. | Not re-checked. | P1 | Repo settings. | GitHub | Owner | None. | None | Historical | Force-push/merge bypass. | `BLOCKED` |
| F-040 | R-06 runtime | Historical Vercel errors not accessible. | Not re-checked. | P2 | Log access limit. | Vercel logs | Observability | None. | None | Historical | Unknown runtime errors. | `BLOCKED` |

## Part 3 — Carried findings F-041 to F-052 (R-06.1 register)

| ID | Source | Original finding | Current verification | Severity | Root cause | Components | Workstream | Correction | Regression test | Verification evidence | Residual risk | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F-041 | R-06.1 | Lock inversion between booking and ledger could deadlock. | Source uses booking→ledger→lead order. | P1 | Inconsistent lock order. | `db/repo/bookings.ts` | Booking integrity | Uniform lock order. | `bookings.admin.test.ts`, `bookings.delete.test.ts` | Suite | Live concurrency not rerun. | `VERIFIED_FIXED` |
| F-042 | R-06.1 | Venue delete destroyed lead history. | Archive preserves leads. | P1 | Physical delete + cascade. | `db/repo/venues.ts` | Booking integrity | Archive when dependent rows exist. | `venues.delete.test.ts` | Suite | Live PG not rerun. | `VERIFIED_FIXED` |
| F-043 | R-06.1 | Admin could set arbitrary booking state. | State machine limits admin to cancel active. | P1 | No transition policy. | `lib/bookingStateMachine.ts` | Booking integrity | Policy module. | `bookings.admin.test.ts` | Suite | None known. | `VERIFIED_FIXED` |
| F-044 | R-06.1 | Booking hard delete rewrote ledger. | Archive/burn rules. | P1 | Destructive delete. | `db/repo/bookings.ts` | Booking integrity | Archive. | `bookings.delete.test.ts` | Suite | Live PG not rerun. | `VERIFIED_FIXED` |
| F-045 | R-06.1 | Lead status became stale after archive/delete. | Reconciled in transaction. | P2 | No cascade of status. | Booking/venue repos | Booking integrity | Transactional reconcile. | Delete tests | Suite | None known. | `VERIFIED_FIXED` |
| F-046 | R-06.1 | Any booking amount could be edited at any time. | Only pristine pre-payment booking; bounds. | P1 | No state/bounds check. | `db/repo/bookings.ts` | Booking integrity | Guard + validation + audit. | `bookings.admin.test.ts` | Suite | None known. | `VERIFIED_FIXED` |
| F-047 | R-06.1 | Admin seed could publish/verify itself. | Seed unclaimed; publish/verify gated. | P1 | Trust bypass. | Venue actions/admin | Prompt 06/Admin | Owner required; reason required. | Venue/admin tests | Suite | Legacy rows still carry old flags (P06-12). | `VERIFIED_FIXED` |
| F-048 | R-06.1 | Audit failure swallowed / split connection. | Financial paths use `auditTx`. | P1 | Best-effort audit. | `lib/audit.ts` | Audit | Transactional audit. | Lock-order tests | Suite | Non-critical `audit()` remains best-effort. | `VERIFIED_FIXED` |
| F-049 | R-06.1 | Admin error masked as empty. | Throws with correlation ID. | P2 | Catch returned empty. | Admin page | Admin | Throw. | Admin tests | Suite | None known. | `VERIFIED_FIXED` |
| F-050 | R-06.1 | Legacy UTR update path. | Deprecated, zero callers. | P2 | Dead path. | UTR repo | Hygiene | Deprecated. | Inspection | Search | File remains for history. | `VERIFIED_FIXED` |
| F-051 | R-06.1 | `checkoutDate` unused; multi-night not implemented. | Still unused. | P2 | Product scope. | Booking flow | Product | Documented. | None | Inspection | Multi-night stays are not a real booking option. | `OWNER_DECISION_REQUIRED` |
| F-052 | R-06.1 | `css-what` override consumer risk. | Cheerio compatibility tests pass. | P1 | Transitive override. | `package.json` | Dependencies | Scoped override. | Compatibility tests | Suite | Future dependency changes can break it. | `VERIFIED_FIXED` |

## Part 4 — Current branch register F-01 to F-21 (alias note)

`docs/audit/FINDINGS_REGISTER.md` uses three-digit-free IDs `F-01`…`F-21`. They are **not** the same findings as `F-001`…`F-021` from the R-06 register. The two schemes are kept separate to avoid a false merge. This part re-evaluates the branch register against current source.

| ID | Source | Original finding and evidence | Current independent verification | Severity | Root cause | Components | Workstream | Implemented correction | Regression test | Verification evidence | Residual risk | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| F-01 | Branch register | Production has one UID group of 12 profiles, 13 profiles, 2 canonical, 11 without Auth users, 3 Auth users without canonical profiles. | External live audit 2026-12-21 reports the same aggregate facts. No live query this revision. | P0 | Legacy Firebase rows + copied UID, no uniqueness constraint. | `public.users`, `auth.users`, `0019` | Identity/DB | Migration preflight aborts; no data change. | `0019_identity_mapping_uniqueness.test.ts`; `identity.integration.test.ts` | 4/4 and identity suite pass | Production crosswalk unresolved. | `BLOCKED` |
| F-02 | Branch register | 3 Auth users have no canonical profile. | External audit same; no live query. | P0 | Incomplete identity provisioning/migration. | `public.users`, mirror | Identity/DB | Idempotent provisioning. | `identity.integration.test.ts` | Suite | Existing affected users stay unmapped. | `BLOCKED` |
| F-03 | Branch register / external Finding 1 | Mirror granted bootstrap admin without email verification. | Re-read `lib/supabase/mirror.ts`: uses `resolveRoles` with `emailVerified`. | P0 | Three copies of policy drifted. | `lib/authPolicy.ts`, mirror, auth, proxy | Auth | One policy function. | `lib/authPolicy.test.ts`; `lib/supabase/mirror.test.ts` | Suite | None known. | `VERIFIED_FIXED` |
| F-04 | Branch register / external Finding 4 | `getServerSession()` returned an unverified session. | Re-read `lib/supabase/server.ts`: wrapper deliberately absent; comment explains why. | P1 | Unsafe convenience helper. | `lib/supabase/server.ts` | Auth | Removed. | Auth tests | Suite | Documentation table still names it (R04 historical). | `VERIFIED_FIXED` |
| F-05 | Branch register / external Finding 2 | Raw UID in mirror warning logs. | Re-read mirror: warnings use `correlationId(uid)`; test asserts no raw UID. | P1 | Logs copied identifier. | `lib/supabase/mirror.ts` | Privacy | Pseudonymised correlation ID. | `mirror.test.ts` | Suite | Correlation ID is stable per UID; still linkable inside logs. | `VERIFIED_FIXED` |
| F-06 | Branch register / external Finding 3 | Proxy dropped provider `error` when forwarding `code`. | Re-read `proxy.ts`: forwards `error`, `error_code`, `error_description`. E2E case exists around lines 454–473. | P1 | Query parameters were rebuilt. | `proxy.ts`, callback | OAuth | Error precedence preserved. | `app/auth/callback/route.test.ts`; auth E2E case | Suite; E2E not run this revision | E2E evidence is from source, not re-executed. | `VERIFIED_FIXED` |
| F-07 | Branch register / external Finding 5 | E2E cookie always set `email_confirmed_at`. | Re-read `tests/e2e/support/authSession.ts`: null when `emailVerified === false`. | P1 | Fixture did not model Auth. | E2E support | Test correctness | Conditional timestamp. | Auth E2E design | Static read | E2E not run. | `FIXED_UNVERIFIED` |
| F-08 | Branch register | Two migrations share `0019` (`identity_mapping_uniqueness` and `align_legacy_nullability`). | Re-read migration numbering test and current files. Collision still exists across branches. | P0 | Parallel branches chose the same number. | `db/migrations/*` | DB/owner | Numbering guard test. | `migration-numbering.test.ts` | Suite | Merge order is not chosen. | `OWNER_DECISION_REQUIRED` |
| F-09 | Branch register | 19 Drizzle entries vs 24 Supabase history entries, six `0012` family rows. | Historical external audit agrees. No live query. | P1 | Manual/repeated applications. | `db/migrations/meta/_journal.json`, Supabase history | DB/ops | Documented lineage; no rewrite. | None | Historical | History still not reproducible. | `BLOCKED` |
| F-10 | Branch register | 10 live columns absent from repository schema. | Historical external audit lists the same columns. | P1 | Out-of-band DDL. | `db/schema`, production | DB | Documented diff. | None | Historical | Repository replay differs from production. | `BLOCKED` |
| F-11 | Branch register | Money/rule columns are `text`/`text[]` live, different in source. | Historical external audit; public code casts price defensively (`::numeric`, regex). | P1 | Out-of-band DDL. | `venues`, `leads`, `bookings` | DB | Public read casts; no conversion. | `lib/pricing.test.ts`; projection test | Suite | Write paths may assume numeric. | `BLOCKED` |
| F-12 | Branch register | `venues_slug_idx` is not unique live; repository expects unique partial. | Historical external audit. Public slug read uses `.limit(1)`, so duplicates could resolve arbitrarily. | P1 | Missing uniqueness. | `venues.slug` | DB | No change. | Public lookup tests | Suite | Two rows with one slug could show one listing’s data under another URL. | `BLOCKED` |
| F-13 | Branch register | No CI run for the branch; push trigger limited. | Workflow source now triggers on `**`; no run this revision. | P1 | Trigger scope. | `.github/workflows/ci.yml` | CI | Trigger widened. | Workflow inspection | Static | CI not executed on this branch here. | `FIXED_UNVERIFIED` |
| F-14 | Branch register | `main` has no readable protection. | Not re-checked. | P1 | Repo settings. | GitHub | Owner | None. | None | Historical | Force-push/merge bypass. | `BLOCKED` |
| F-15 | Branch register | No proven recovery point. | No backup available. | P0 | Free plan / no export approval. | Backup | Ops/owner | Fail-closed scripts. | `r03aPolicy.test.ts` | Historical | Data loss unrecoverable. | `BLOCKED` |
| F-16 | Branch register | Backup report summary/detail disagree. | Re-read both: historical report kept; corrected doc exists. | P3 | Documentation. | `BACKUP_RECOVERY_AUDIT...`, `docs/operations/BACKUP_AND_RESTORE.md` | Docs | Corrected in new doc. | None | Read | Historical report still contains the error by design. | `VERIFIED_FIXED` |
| F-17 | Branch register | OAuth usability unproven: one client, disabled allowlist row, zero consents. | External live audit confirms authenticated connection not proven. | P1 | Dashboard-only steps. | MCP/OAuth | MCP/owner | None. | None | Historical | First real connection is untested. | `BLOCKED` |
| F-18 | Branch register | 18 unused-index advisories. | External audit same; all indexes valid. | P2 | Near-empty tables. | DB indexes | DB | None. | None | Historical | Write overhead only. | `ACCEPTED_RISK` |
| F-19 | Branch register | Leaked-password protection disabled. | External live audit confirms. | P2 | Free plan. | Supabase Auth | Owner | None. | None | Historical | Compromised passwords accepted. | `ACCEPTED_RISK` |
| F-20 | Branch register | One PostgreSQL `syntax error` log event. | Not reproducible; no statement text. | P2 | Unknown. | DB logs | Observability | None. | None | Historical | Unknown query failure. | `INVESTIGATING` |
| F-21 | Branch register; external repo audit | CI E2E `lead-booking` fails with `ERR_NAME_NOT_RESOLVED` at `http://127.0.0.1:3000/booking/…`; protected redirect points to `https://citiviser.test`. One test, retried twice; other jobs pass. | Read the register and test helper. Root cause not reproduced; browser unavailable. | P1 | Guest session not accepted on that navigation; redirect host does not resolve. | E2E helper, `proxy.ts`, booking route | CI/owner | No fix claimed. | None | Recorded failure run 50734939700 | Could be branch or runner; unknown. | `INVESTIGATING` |

## Part 5 — External repo and live audit findings (2026-12-21)

These findings are additional to the R-06 IDs. Where they duplicate an existing item, the row points to it instead of creating a second fix.

| ID | Source | Original finding and evidence | Current independent verification | Severity | Root cause | Components | Workstream | Implemented correction | Regression test | Verification evidence | Residual risk | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| N-01 | External repo audit §1 | Audit report said 55 changed files while GitHub reported 41. | Re-read external report; it corrects itself and explains the count. | P4 | Counting method. | Audit docs | Docs | None. | None | Read | Low; evidence readers may miscount. | `ACCEPTED_RISK` |
| N-02 | External repo audit Finding 1 | Bootstrap admin mirrored without verified email. | Fixed in `lib/supabase/mirror.ts` via `resolveRoles`; see F-03. | P0 | Policy drift. | Mirror/auth/proxy | Auth | One policy. | `authPolicy.test.ts`, `mirror.test.ts` | Suite | None known. | `VERIFIED_FIXED` |
| N-03 | External repo audit Finding 2 | Raw UID in logs. | Fixed with `correlationId`; see F-05. | P1 | Privacy. | Mirror | Privacy | Pseudonym. | `mirror.test.ts` | Suite | Stable correlation ID remains linkable. | `VERIFIED_FIXED` |
| N-04 | External repo audit Finding 3 | Proxy lost provider error. | Fixed; see F-06. | P1 | Query rewrite. | Proxy | OAuth | Error keys forwarded. | Callback test + E2E case | Suite | E2E not re-run. | `VERIFIED_FIXED` |
| N-05 | External repo audit Finding 4 | `getServerSession()` unsafe. | Removed; see F-04. | P1 | Unsafe helper. | `lib/supabase/server.ts` | Auth | Removed. | Auth tests | Suite | Historical docs name it. | `VERIFIED_FIXED` |
| N-06 | External repo audit Finding 5 | E2E cookie always verified. | Fixed in fixture; see F-07. | P1 | Fixture mismatch. | E2E support | Tests | Conditional timestamp. | E2E design | Static | E2E not run. | `FIXED_UNVERIFIED` |
| N-07 | External live audit §3 | 12 profiles claim one UID; 3 Auth users lack canonical profile; `0019` preflight will reject live data. | Historical live evidence; no live query now. | P0 | Identity crosswalk. | `public.users`, `0019` | Identity/DB | Preflight fails closed. | Migration/identity tests | Suite | Production cannot migrate yet. | `BLOCKED` |
| N-08 | External live audit §3 | 0 active host profiles and 0 verified host-owned venues; 2 active admin profiles. | Historical; consistent with P06-15 empty inventory. | P1 | No verified host inventory. | Public catalogue | Product/data | Public surfaces show zero. | Empty-result tests | Suite | No real public inventory. | `BLOCKED` |
| N-09 | External live audit §4 | 15 public tables, 15/15 RLS, 18/18 FKs, 0 direct anon/auth grants, 0 column grants, 0 browser function execution; restrictive deny policies present. | Historical live evidence. **Conflicts with R-04 (2026-12-15), which found broad grants on 12 tables and `0010` pending.** The two measurements cannot both describe the same moment. | P1 | A hardening change or a measurement difference occurred between reports. | DB privileges/RLS | DB/owner | None this revision. | R-04 replay; live audit | Historical, contradictory | Register does not claim least privilege until a fresh check reconciles the conflict. | `INVESTIGATING` |
| N-10 | External live audit §4 | `0010` appears applied live (0 grants), while R-03/R-04 recorded it pending. | Same conflict as N-09. | P1 | History vs effect mismatch. | `0010`, migration history | DB | None. | None | Historical | Migration state uncertain. | `INVESTIGATING` |
| N-11 | External live audit §5 | Authenticated MCP OAuth not proven; allowlist row disabled; zero consents; 5/5 Edge source matches repository. | Historical. | P1 | Owner/dashboard steps. | MCP/OAuth | MCP/owner | Source matches; no deploy. | Deno tests not run | Static | First real client is the first test. | `BLOCKED` |
| N-12 | External live audit §6 | 10 extra columns, 19 type/nullability differences, non-unique slug index, 2 duplicate slug groups, extra indexes. | Historical. | P1 | Out-of-band DDL. | Schema | DB | Documented. | Projection test only | Historical | Repo replay not equal to live. | `BLOCKED` |
| N-13 | External live audit §7 | 19 Drizzle vs 24 Supabase migration entries; six `0012*`, manual retries. | Historical. | P1 | Manual/repeated application. | Migration history | DB/ops | Documented. | None | Historical | Provenance not reproducible. | `BLOCKED` |
| N-14 | External live audit §8 | 13 profiles, 2 canonical, 11 non-canonical; 2 active admins; 0 active hosts; deleted 0. | Historical. | P0 | Identity crosswalk. | Users | Identity | None. | None | Historical | Wrong-person risk. | `BLOCKED` |
| N-15 | External live audit §9 | No managed backups; PITR off. | Historical. | P0 | Free plan. | Backup | Owner | None. | None | Historical | No recovery point. | `BLOCKED` |
| N-16 | External live audit §10 | Leaked-password protection disabled; 18 unused indexes. | Historical; see F-18/F-19. | P2 | Plan/settings. | Auth/DB | Owner | None. | None | Historical | Residual auth/index risk. | `ACCEPTED_RISK` |
| N-17 | External review notes | External review confirmed five auth findings against the then-current source. | Re-read source: all five have since been corrected (F-03…F-07). | P2 | Audit timing. | Auth | Auth | Corrections landed. | Named tests | Suite | E2E gaps remain. | `VERIFIED_FIXED` |
| N-18 | External repo audit §5 | Identity migration not safe to run in production until crosswalk is resolved. | Still true; preflight will reject 12-row duplicate. | P0 | Data conflict. | `0019` | Identity/DB | Fails closed. | Migration tests | Suite | No production migration. | `BLOCKED` |

## Part 6 — Cross-audit conflicts that must not be silently resolved

| ID | Conflict | Evidence A | Evidence B | Current position | Status |
|---|---|---|---|---|---|
| X-01 | Production grants/RLS state | R-04 (2026-12-15): broad `anon`/`authenticated` grants on 12 tables; `0010` not applied. | External live audit (2026-12-21): 15 tables RLS, 0 direct anon/auth grants, restrictive deny policies present. | Both are preserved. A fresh read-only privilege query is required before calling the database least-privilege. | `INVESTIGATING` |
| X-02 | Public catalogue count | R-06 (2026-12-16): 0 venue links, 0 public API rows. | External live audit (2026-12-21): 89 published, 0 verified host-owned, 90 rows. | Both can be true: 89 published but 0 satisfy the public predicate. The canonical count is 0. | `VERIFIED_FIXED` (policy) / data `BLOCKED` |
| X-03 | `0010` application state | R-03/R-04: pending, effects absent. | External live audit: 0 browser grants, consistent with `0010` applied. | Recorded as a conflict, not a resolution. Fresh catalog query required. | `INVESTIGATING` |
| X-04 | Changed-file count in external audit | External report initially says 55. | GitHub metadata says 41; report corrects itself. | Counting-method discrepancy, not a code defect. | `ACCEPTED_RISK` |
| X-05 | Two `0019` migrations | Branch A: identity mapping uniqueness. | Branch B: legacy nullability. | Merge order is an owner decision; numbering guard fails on a bad merge. | `OWNER_DECISION_REQUIRED` |

## Part 7 — Status summary and next dependencies

| Status | Count (this register) | Notes |
|---|---:|---|
| `VERIFIED_FIXED` | 54 | Source + named test/direct check passed in this revision. Production behaviour is not implied. |
| `FIXED_UNVERIFIED` | 5 | P06-07 (Deno), F-07/N-06 (E2E fixture), F-13 (CI trigger), F-30 (dependency audit). |
| `OPEN` | 6 | F-012, F-013, F-015, F-020, F-036, plus one duplicated external alias. |
| `INVESTIGATING` | 6 | F-20, F-21, N-09, N-10, X-01, X-03. |
| `BLOCKED` | 31 | Identity, schema drift, backup, production admin, media, governance, live catalogue. |
| `OWNER_DECISION_REQUIRED` | 4 | P06-12 (verification evidence), F-08/X-05 (0019 order), F-051 (multi-night). |
| `ACCEPTED_RISK` | 5 | F-18, F-19, N-01, N-16, X-04. |

Counts are of register rows, not of underlying defects; some external rows alias an R-06 finding.

### Next prompt dependencies (not implemented here)

1. **Identity workstream:** owner-approved crosswalk for the 12-row duplicate UID and 3 Auth users without profiles; then the chosen `0019` order.
2. **Database workstream:** fresh read-only live privilege/schema check to resolve X-01/X-03; restorable backup and isolated restore before any migration.
3. **Owner decisions:** `main` protection, Cloudinary signed uploads, Supabase Auth settings, leaked-password protection, production `ADMIN_EMAIL`/bootstrap policy.
4. **Verification workstream:** run Deno MCP tests and browser E2E in an environment that has both; re-run CI on the pushed branch.
5. **Product evidence:** define the durable human-review record that makes `verified=true` defensible, then onboard real host-owned listings. Suggested price and unit help guests but are not required for discovery. No listing may be verified or published to fill the catalogue.

### Statement of no production change

No production record was created, updated, deleted, published, verified or migrated for this register or for Prompt 06. No production privilege, deployment, DNS record or secret was changed. The only live-database facts used are quoted from prior read-only audits and are labelled historical.
