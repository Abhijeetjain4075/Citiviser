# Prompt 06 — Public venue/stay visibility: evidence

**Date:** 2026-12-21
**Branch:** `fix/auth-identity-lifecycle-2026-12-20`
**Scope:** public eligibility, guest-safe projections, metadata/API agreement, discovery leakage, public API limits/cache, AI and MCP public tools.
**Production changes:** none.

## 1. Canonical policy

A venue is publicly discoverable only when **all** of these are true:

| Fact | Required value |
|---|---|
| status | `published` |
| verified | `true` |
| owner | non-empty `owner_uid` |
| deletion | `deleted_at IS NULL` |
| listing type | `Venue` or `Stay` |

Price is a separate concern. Citiviser is quote-led: a host may quote after an inquiry, so a listing with an unknown price is still discoverable and shows "Price on request". A positive amount **and** a supported unit (`day`, `per_day`, `night`, `per_night`, `event`, `per_event`, `hour`, `per_hour`) are required only for price display, price comparison, price filtering and price sorting. An unknown price never matches a budget filter and never ranks as a rate. Availability is never implied by eligibility; the quote and host confirmation flow states this on every inquiry surface.

An ownerless legacy row that is published/unclaimed and is a Venue/Stay can keep a **claim page**. It is `noindex, nofollow`, has no Offer schema, no booking widget and no verified badge.

Implementation:

- SQL: `db/repo/venues.ts::publicVenueConditions()`
- JS mirror: `lib/venueVisibility.ts::isPublicVenueEligible()`
- Price/unit parsing: `lib/pricing.ts`
- Detail gate: `lib/publicDetailResources.ts`, `app/venues/[slug]/page.tsx`

`verified` is accepted only as the stored result of the documented admin review action: `setVenueVerified` in `app/admin/page.tsx` requires a written reason of at least 8 characters and writes a transactional audit entry. A non-null owner UID, a verified email, AI text or AI enhancement never sets it. The code cannot reconstruct a historical review that left no record. Production currently has 0 verified host-owned rows (external live audit, not re-measured), so the correct public inventory is empty.

## 2. Surface alignment

| Surface | Public read | Predicate | Projection |
|---|---|---|---|
| Homepage grid and count | `listPublicVenues`, `countPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/venues` directory | `listPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/venues/[slug]` | `getPublicVenuePageBySlug` | canonical, or ownerless claim page | `PUBLIC_VENUE_DETAIL_COLUMNS` |
| `/[city]` | `listPublicVenues`, `countPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/sitemap.xml` | `listPublicVenueSitemapEntries` | canonical | slug + updatedAt |
| `/feed.xml`, `/atom.xml` | `listPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/api/seo/index-all` | `listPublicVenueSlugs` | canonical | slug |
| `/api/venues` | `listPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/api/venues/[id]` | `getPublicVenueById` | canonical; never claim pages | `PUBLIC_VENUE_DETAIL_COLUMNS` |
| `/api/agent-search` | `listPublicVenues` | canonical | `PUBLIC_VENUE_COLUMNS` |
| `/api/ai-chat` | `listPublicVenues`, detail by id | canonical | `PUBLIC_VENUE_COLUMNS` |
| MCP `search_venues` | canonical row helper in Deno | canonical | public fields only |
| MCP detail/media/availability | canonical row helper | canonical | public fields only |

Private authenticated reads (`getVenueById`, `listVenues`) remain for host/admin/booking workflows. They are not public inventory and are not called by a public route.

## 3. Privacy scan

Command:

```bash
rg -n "ownerUid|ownerEmail|ownerPhone|hostUpiId|owner_uid|owner_email|owner_phone|host_upi_id|pincode|kyc|authorUid" \
  app/page.tsx app/venues app/\[city\]/page.tsx app/sitemap.ts \
  app/atom.xml/route.ts app/feed.xml/route.ts app/api/venues \
  app/api/agent-search/route.ts app/api/ai-chat/route.ts \
  lib/publicDetailResources.ts lib/venueVisibility.ts components/VenueCard.tsx
```

Result (2026-12-21):

```
lib/venueVisibility.ts:35:  ownerUid?: string | null;
lib/venueVisibility.ts:47:    typeof venue.ownerUid === "string" &&
lib/venueVisibility.ts:48:    venue.ownerUid.trim().length > 0 &&
lib/venueVisibility.ts:90:    ownerUid: "claimed",
lib/venueVisibility.ts:98:  ownerUid?: string | null;
lib/venueVisibility.ts:109:    venue.ownerUid === null &&
```

Only the predicate references the owner field. No public page, card, API or feed file matched a private host field. The scan was re-run on 2026-12-21 against the reviewed tree, with the detail-page client components and `/api/seo/index-all` added to the file list.

The detail page no longer sends a full row to a client component. It sends:

- `RecentlyViewedTracker`: id, slug, name, images, category, city, nullable price, price unit.
- `VenueBookingWidget`: id, name, nullable price, known unit or none, capacity. The card shows "Price on host quote" when the rate is unknown.
- Metadata/JSON-LD: public name, description, city, state, image, amenities, positive price only when a rate exists.

Reviews select `id`, `venueId`, `authorName`, `rating`, `text`, `createdAt`. No reviewer account ID is selected.

## 4. Truth-table tests

`lib/venueVisibility.test.ts` covers the full combination set:

- status: published / pending / rejected / suspended / deleted / unclaimed / blank / undefined
- verified: true / false / null / undefined / "true" / 1
- owner: present / padded / empty / blank / null / undefined / non-string
- deleted: null / Date / ISO string / undefined
- listing type: Venue / Stay / lowercase / Other / blank / null / undefined
- price and price unit: every value, asserted to have no effect on eligibility

Assertions:

- Only the all-valid combination is eligible.
- A missing, malformed or non-boolean fact always fails closed, and a non-null owner UID without `verified` is rejected.
- No result is memoised, so repeated calls after a change re-evaluate.
- Quote-led: no price or unit removes a listing from discovery; `hasKnownPublicPrice` rejects zero, negative, blank, non-numeric and unit-less prices.
- Claim-page boundary: ownerless legacy rows are claim-only, not bookable.
- Detail boundary: a non-eligible row cannot be a bookable detail; a claimed verified row with no price can.

`db/repo/publicProjection.test.ts` checks:

- the SQL predicate contains exactly the five public conditions and no price condition;
- `PUBLIC_VENUE_COLUMNS` and `PUBLIC_VENUE_DETAIL_COLUMNS` contain only allowed public fields;
- owner/contact/address/KYC/internal fields are absent.

`db/repo/venues.public.test.ts` checks the repository list/detail/count/slug reads use the predicate and projection and bound their limits.

## 5. API, cache and discovery tests

| Test | What it asserts |
|---|---|
| `app/api/venues/route.test.ts` | limit/offset bounds, safe response shape, canonical predicate, cache header |
| `app/api/venues/[id]/route.test.ts` | 400 invalid id, 404 suppressed/claim row, canonical fields only |
| `app/api/agent-search/route.ts` (static inspection) | calls `listPublicVenues`; capacity mapping now keeps `null`; no private fields |
| `app/api/ai-chat/route.ts` (static inspection) | calls canonical list/detail; `VenueContext` fields stay nullable; no owner/contact fields |
| `app/feed.xml/route.test.ts` | only canonical slugs; no suppressed row |
| `app/atom.xml/route.test.ts` | only canonical slugs; no suppressed row |
| `app/sitemap.test.ts` | only canonical venue URLs; no private/claim URL |
| `lib/publicDetailResources.test.ts` | detail/API agreement; claim page only for ownerless legacy row |
| `lib/revalidateVenue.test.ts` | detail, city, `/`, `/venues`, sitemap, feed, atom invalidated after a write |
| `lib/pricing.test.ts` | zero/blank/non-numeric price is null; unit labels; unsupported unit null |

## 6. Test execution

| Check | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx vitest run` | exit 0; 85 files passed, 3 skipped; 687 tests passed, 20 skipped |
| `npm run build` | exit 0 |
| `npx vitest run lib/revalidateVenue.test.ts` | 2/2 passed |
| `npm run lint` | exit 0; 0 errors, 74 warnings (the same baseline count; all are pre-existing `any`/effect warnings, none from this change) |
| `npx vitest run lib/venueVisibility.test.ts db/repo/publicProjection.test.ts lib/publicDetailResources.test.ts` | focused visibility/predicate/detail suites pass |

### Local production-server smoke (no database)

`npm run start` on port 3000, then `curl`:

| Route | Result |
|---|---|
| `/` | 200 HTML |
| `/venues` | 200 HTML |
| `/sitemap.xml` | 200 XML |
| `/feed.xml` | 200 RSS |
| `/atom.xml` | 200 Atom |
| `/api/venues` | 500 `{"error":"Failed to list venues"}` because `DATABASE_URL` is unset |
| `/venues/does-not-exist` | 500 because the database is unavailable; not a 404 proof |

A grep of the four 200 HTML/XML bodies for `ownerUid`, `owner_uid`, `ownerEmail`, `owner_email`, `ownerPhone`, `owner_phone`, `hostUpiId`, `host_upi_id`, `pincode`, `kyc` and `author_uid` returned **none**. This is a local empty-database check, not a production crawl.

Deno MCP checks were executed locally after the review (Deno 2.9.8, same version as CI): `deno fmt --check`, `deno lint`, `deno check --frozen` and `deno test --frozen` all exit 0, **57 tests passed, 0 failed**. The deployed Edge Function was not changed.

Not executed:

- Playwright E2E: no Chromium/staging.
- Live HTML/RSC byte capture: no running production-equivalent database or browser.
- Live database inventory query: no read-only `DATABASE_URL`.

No unexecuted test is reported as passed.

## 7. Suppressed-property inventory

The canonical public count is derived from the predicate. The script `scripts/public-visibility-inventory.mjs` prints aggregate counts only, with no names, IDs or contacts. It was not run because no read-only connection is available.

Latest external live audit facts (2026-12-21, **not re-measured**):

| Fact | Value |
|---|---|
| Total venue rows | 90 |
| Published | 89 |
| Verified host-owned | 0 |
| Positive numeric price | 0 |
| Known `price_unit` | 0 |
| Canonical eligible | **0** |

Why each suppressed row is not public, in policy terms:

- 89 published rows fail verification and/or owner and/or listing type.
- At least one row is not published.
- No row has a recorded verified host owner.

Price is not a suppression reason: the external audit's 0 positive prices and 0 known units are printed by the script as informational counts (`eligible_price_unknown`, `eligible_unit_unknown`) and do not reduce the eligible count.

The owner must supply genuine, verified, host-owned listings. A real price and unit help guests but are not required for discovery. No sample row was inserted, no listing was verified, and no row was published to change this result.

## 8. Independent review corrections

A second, adversarial pass over the uncommitted diff found and fixed:

1. **Price blocked general discovery.** The first implementation required a positive price and a supported unit in the discovery predicate. That contradicts the quote-led marketplace model, so price was removed from `publicVenueConditions()` and from `isPublicVenueEligible`. Price rules now apply only to display, comparison, filtering and sorting (`hasKnownPublicPrice`).
2. **The directory hid quote-led listings at "Any Price".** `VenuesClient` required a known price even at the unfiltered slider position. It now filters by price only when a budget is active.
3. **Hard casts hid null prices.** `app/page.tsx`, `app/[city]/page.tsx`, `app/venues/page.tsx`, the detail page and `app/host/HostClient.tsx` cast `price` to `number`. All now keep `null` and render "Price on request"; the host card no longer appends a fabricated `/day`.
4. **MCP rejected unknown prices.** `isPublicVenueRowEligible` no longer checks price or unit; the max-price filter still excludes an unknown price.
5. **Inventory script mixed price into eligibility.** It now reports eligibility without price and prints price/unit gaps as separate informational counts, plus `databaseHost`, `databaseName` and `measuredAt`, and it fails loudly instead of printing zeros when the query fails.
6. **Duplicate import removed.** `getPublicVenuesByIds` used a dynamic `drizzle-orm` import for `inArray`; the module now imports it once.

Both the SQL predicate and the JS mirror are kept on purpose. The database must filter before it transfers rows; the JS gate validates rows already in memory (page props, fixtures, MCP rows). They are one contract, tested against one truth table, and the projection test guards the SQL shape.

## 9. PR #120 review

- PR: `fix/public-venue-verification-boundary-2026-11-11`
- Head: `ddfe867083f7d5550733571e2b4d4d25e8092896`
- Merge base with this branch: `0eed39fd81d03503d4731411405658fd11057626`
- Size: 28 files, 68 commits, +1018/−370.
- Useful work: `lib/venueVisibility.ts`, `lib/pricing.ts`, truth-table tests, API tests.
- CI: runs 43063646104 and 43061345378 failed before a runner was assigned (`runner_id=0`, no logs). CI success is unproven.
- Decision: port and adapt the useful helpers/tests; do not merge the 68-commit branch.
- PR #120 remains open. Closing or merging it is an owner decision.

## 10. Residual risks

1. **Verification evidence:** the predicate trusts the stored `verified` flag. A durable human-review record is still an owner/product decision.
2. **Live inventory:** production still has 0 eligible listings. The site is honest but commercially empty.
3. **Schema drift:** production `price` is text and `venues_slug_idx` is non-unique. Public reads cast defensively, but a unique slug index is still blocked on database work.
4. **MCP:** the Deno change is not test-executed or deployed.
5. **Browser/RSC:** no byte-level capture of serialized HTML/RSC was possible. Static projection tests and the grep scan are the available evidence.
6. **Caches:** Next revalidation covers the app cache. External CDN/search-engine caches may retain an old URL until recrawl.
7. **Claim page:** an ownerless legacy row can still be read by a person who knows the URL. It is noindex and has no booking path, but it is not access-controlled.

## 11. No-change statement

No production record was created, updated, deleted, published, verified, migrated or granted a new privilege for this work. No deployment, DNS change or customer contact was made.
