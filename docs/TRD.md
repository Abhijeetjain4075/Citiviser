# Citiviser — Technical Requirements Document (TRD)

> **SUPERSEDED-NOTICE-2026:** This document predates the completed
> Firebase → Supabase/PostgreSQL migration and contains outdated architecture
> claims (Firestore collections, Firebase Auth, Firebase Storage, Firebase
> deploy workflows). The authoritative current architecture is:
> **Supabase Auth + PostgreSQL (Drizzle ORM) + Cloudinary + Groq**, with
> identity verified server-side (Supabase JWT) and all data in Postgres.
> This file is retained for historical design rationale only; where it
> conflicts with the code or `README.md`, the code wins.

| | |
|---|---|
| **Status** | Living document — v1.0 |
| **Companion to** | [PRD.md](./PRD.md) (what/why), [DESIGN.md](./DESIGN.md) (architecture rationale) |
| **Last Updated** | July 2026 |

> This TRD describes the system as it is actually implemented. Field names, function signatures, and collection names below are taken directly from the live codebase, not idealized versions of them.

---

## 1. Introduction & Scope

This document specifies the technical requirements, data model, and system interfaces for Citiviser's booking marketplace. It covers the guest booking funnel, host onboarding, the AI assistant, the SEO/growth engine, and the security architecture protecting all of the above. It does **not** cover business rationale (see PRD) or architectural trade-off reasoning (see DESIGN).

## 2. System Overview

| Layer | Technology | Notes |
|---|---|---|
| Framework | Next.js 16 (App Router) | Server Actions used for all mutations — no separate REST layer for internal writes |
| UI | React 19, Tailwind CSS | |
| Database | Firebase Firestore | Document model, security-rules-enforced access control |
| Auth | Firebase Authentication | Google OAuth (hosts/guests), Anonymous (guest pre-auth), Phone/OTP (unclaimed-venue host verification) |
| File Storage | Firebase Storage | Owner-UID-scoped paths for venue photos and KYC documents |
| Hosting | Vercel | Auto-deploy from `main` branch |
| AI Inference | Groq (Llama 3.3 70B) | Chat assistant, listing/blog verification, price negotiation |
| Image Hosting (listing photos) | Cloudinary | Client-side signed upload |
| Email | Resend | Contact form delivery |
| Rules/Indexes Deployment | GitHub Actions | `firebase deploy --only firestore:rules,firestore:indexes,storage:rules`, triggered on push to files that change them |

## 3. Data Model

Collections as defined in `types/index.ts` and enforced by `firestore.rules`.

### 3.1 `venues`
| Field | Type | Notes |
|---|---|---|
| `status` | `"unclaimed" \| "pending" \| "active" \| "rejected" \| "inactive"` | Gates public visibility |
| `ownerUid` | `string \| null` | Null for unclaimed venues until a host verifies |
| `ownerUpiId` | `string` | The actual payout destination — required before a venue can accept bookings |
| `slug` | `string` | Canonical path segment: **`/venues/{slug}`** (plural — a recurring source of bugs when hardcoded elsewhere, see §12) |
| `lastPingedAt` | `Timestamp \| string \| null` | Used for unclaimed-venue outreach cooldown |
| `price`, `category`, `city`, `maxGuestCapacity`, `amenities[]` | — | Core listing attributes |

### 3.2 `leads`
| Field | Type | Notes |
|---|---|---|
| `status` | `"new" \| "pinged" \| "quoted" \| "pending_utr" \| "accepted" \| "rejected" \| "expired" \| "archived"` | The full lead lifecycle |
| `guestUid` | `string` | Owner of the lead — matched against the authenticated caller for all reads/updates |
| `venueId` | `string` | |
| `hostQuoteAmount` | `number` | Set only when status transitions to `quoted` |
| `expiresAt` | `Timestamp` | Server-enforced in `submitUTR` — a lead past this cannot be paid against |

### 3.3 `bookings`
| Field | Type | Notes |
|---|---|---|
| `status` | `"slot_locked" \| "pending_utr" \| "utr_submitted" \| "confirmed" \| "completed" \| "cancelled" \| "refunded"` | Note: created only at UTR-submission time in the lead-based flow — enters directly at `utr_submitted`, not `slot_locked` (that state is only used by the legacy direct-booking path, `createBooking`) |
| `leadId` | `string \| undefined` | Present only for bookings originating from the lead funnel |
| `ownerUid` | `string` | **The correct field for host-ownership checks.** A prior bug checked a nonexistent `hostUid` field, silently bypassing authorization (fixed). |
| `utr`, `utrVerified`, `utrSubmittedAt` | — | Payment verification trail |
| `platformFee` | `0` (literal type) | Not a business-logic value — a type-level guarantee of the zero-commission model |
| `advanceAmount`, `balanceAmount` | `number` | 20%/80% split, computed server-side in `calcBookingAmounts()` |

### 3.4 `utrLedger`
Keyed by the UTR string itself. Exists purely to prevent the same UTR being submitted twice across different bookings (double-spend / replay prevention). No client access.

### 3.5 Other collections
`users`, `hosts`, `blogs`, `notifications`, `errorLogs`, `moderation`, `system`. The legacy `vendors` collection referenced in earlier rule iterations was confirmed empty in production and fully removed.

## 4. Server Actions Reference

All mutations run through Next.js Server Actions in `app/actions/*.ts`, executing with Firebase Admin SDK privileges (bypassing client security rules by design, with authorization checks written explicitly in the action itself).

| Action | File | Purpose | Key Guard |
|---|---|---|---|
| `createBooking` | `booking.ts` | Legacy direct-booking path (bypasses the lead funnel) | Venue must be `active`; no date conflict |
| `submitUTR` | `booking.ts` | Guest submits payment proof against a quoted lead | Lead ownership match, expiry check, double-booking check, UTR replay check — all inside one Firestore transaction |
| `confirmBooking` | `booking.ts` | Host confirms payment was actually received | `booking.ownerUid === hostUid`, status must be `utr_submitted` |
| `cancelBooking` | `booking.ts` | Guest-initiated cancellation with time-based refund tiers | Ownership match; blocks cancellation of terminal-state bookings |
| `notifyHostOfNewLead` | `booking.ts` | Dispatches a notification to the venue owner after lead creation | Non-fatal — a notification failure never blocks the guest's flow |
| `linkAnonLeadToRealUser` | `booking.ts` | Re-owns a lead created under an anonymous UID once the guest logs in properly | Verifies the claimed anonymous UID actually matches the lead before migrating |
| `submitBlog` | `blog.ts` | Host/editorial blog submission with AI verification | Rate-limited to 3 submissions per author per 24 hours |

## 5. Security Requirements

This section reflects the actual, current security posture — including what was previously broken and has since been corrected.

### 5.1 Authentication & Session
- Firebase ID tokens are exchanged for an **HttpOnly, Secure, SameSite=Strict** session cookie via a dedicated `/api/auth/session` route. The token is never accessible to client-side JavaScript, closing the token-theft vector that a `document.cookie`-based approach would leave open under any future XSS.
- Login is handled via an in-page `LoginModal` component, not a dedicated `/login` route — a pattern to preserve consistently in any new authenticated surface.

### 5.2 Authorization
- Firestore security rules enforce row-level ownership on `leads` (guest can only read/update their own) and controlled host-update paths for quote submission.
- The Host Quote Gateway (`/host/quote/[leadId]`) requires either Google-login-with-UID-match (claimed venues) or Firebase Phone OTP (unclaimed venues) — this page previously had **no** authentication at all, exposing guest PII and allowing quote forgery. This is now closed.
- Storage rules scope venue-photo and KYC-document upload paths by owner UID (`venues/{ownerUid}/{venueId}/...`), preventing any authenticated user from overwriting another host's files.

### 5.3 Application-Layer Protections
- Content-Security-Policy header restricting script/connect/img sources to an explicit allowlist (Firebase, Cloudinary, Groq-adjacent domains, Google reCAPTCHA for phone auth).
- Rate limiting (in-memory, per-Vercel-instance) on all publicly reachable AI/compute endpoints: contact form (5/15min/IP), AI chat (20/hr/IP, capped message count and length), agent search (30/hr/IP).
- All user-supplied text is HTML-escaped before interpolation into outbound email (contact form) to prevent stored XSS in the admin's inbox.
- Cron/scraper endpoints authenticate via `Authorization: Bearer` header only — not URL query parameters, which would leak the secret into logs and browser history.

### 5.4 Data Integrity
- UTR format validated as 12-character alphanumeric (not digits-only — several major Indian banks issue alphanumeric UTRs).
- A dedicated ledger collection prevents the same UTR being used to confirm two different bookings.
- Booking creation checks for a date/venue conflict inside the same transaction that creates the record, not as a separate pre-check (closing a race-condition window between check and write).

## 6. Non-Functional Requirements

| Category | Requirement |
|---|---|
| **Performance** | No formal SLA yet at current traffic. Firestore composite indexes exist for the query patterns actually used (venue browse, booking-by-guest, booking-by-owner, lead-by-venue, notification-by-uid) to avoid query-time index errors in production. |
| **Availability** | Dependent entirely on Vercel/Firebase free-tier SLAs — no redundancy or failover currently designed, consistent with the zero-operating-cost constraint. |
| **Browser Support** | Modern evergreen browsers; Firebase Phone Auth's invisible reCAPTCHA requires JavaScript. |
| **Accessibility** | `aria-label`/`aria-expanded` props generated via `generateVoiceProps()` on interactive elements — a baseline, not a full WCAG audit. |
| **SEO/Crawlability** | Dynamic `sitemap.ts` and `robots.ts`; `noindex` applied to city landing pages with zero real inventory to avoid thin-content indexing at scale. |

## 7. Third-Party Integrations

| Service | Purpose | Cost Tier |
|---|---|---|
| Firebase (Firestore, Auth, Storage) | Core backend | Spark (free) |
| Vercel | Hosting, Server Actions runtime, cron | Free tier |
| Groq | LLM inference (chat, verification, negotiation) | Free tier |
| Cloudinary | Listing photo hosting | Free tier |
| Resend | Transactional email | Free tier |
| GitHub Actions | Firebase rules/indexes/storage deployment | Free (public/private repo minutes) |

## 8. Infrastructure & Deployment

- **Application code:** Push to `main` → Vercel auto-builds and deploys. No staging environment currently exists — `main` is production.
- **Firebase rules/indexes/storage rules:** Do **not** auto-deploy via Vercel. A dedicated GitHub Actions workflow (`.github/workflows/firebase-deploy.yml`) triggers only on pushes touching `firestore.rules`, `firestore.indexes.json`, or `storage.rules`, and requires `FIREBASE_SERVICE_ACCOUNT` + `FIREBASE_PROJECT_ID` repository secrets. This is a distinct deployment target from the app itself and was, for a period, silently un-deployed after being added — **verify this workflow's run history in the Actions tab whenever these three files change**, don't assume a green Vercel deploy means rules are live.
- **Environment variables:** Reference `.env.example` — notably `NEXT_PUBLIC_ADMIN_EMAIL` (client-visible admin-check value) and `FIREBASE_SERVICE_ACCOUNT`/`FIREBASE_PROJECT_ID` (GitHub Actions secrets, not Vercel env vars).

## 9. Testing & QA Strategy

A Vitest suite now exists (`npm test`), scoped deliberately rather than aiming for blanket coverage — per the testing-strategy principle of focusing on business-critical paths, error handling, and security boundaries over framework code:

- **`lib/utils.test.ts`** — `isValidUTR` and `calcBookingAmounts`, both of which have real history of silently regressing in this codebase (a digits-only UTR regex that rejected real bank UTRs; a `platformFee` computed at 10% against a type declaring it must be `0`).
- **`app/actions/booking.test.ts`** — the full `submitUTR` validation chain (malformed/fraudulent UTR, missing lead, authorization boundary, wrong status, expiry, double-booking conflict, UTR replay), `confirmBooking`'s ownership/status checks, `cancelBooking`'s refund tiers and lead-consistency behavior, and `linkAnonLeadToRealUser`'s UID re-ownership security boundary — using a purpose-built Firestore mock rather than a live emulator (no Java/Firebase-CLI dependency, consistent with the Termux-only operating constraint in `docs/DESIGN.md` §2).
- **`app/actions/admin.test.ts`** — the multi-admin grant/revoke/status actions: `requireAdmin()`'s rejection correctly propagates and blocks any claim mutation, existing custom claims are preserved (not clobbered) on grant, the self-lockout safeguard on revoke, and that only the `admin` claim is removed on revoke while everything else on the user is left untouched.
- **`lib/notifications.test.ts`** — `markNotificationRead`'s ownership boundary (a caller cannot mark someone else's notification read just by knowing its ID) and `markAllRead`'s scoping to a single user, plus both functions' documented "fail silently, never throw" resilience design.

**Test infrastructure note:** `server-only` (the Next.js build-time guard imported at the top of `lib/auth.ts`, `lib/firebaseAdmin.ts`, `lib/email.ts`, `lib/sms.ts`, `lib/notifications.ts`) isn't a real resolvable package outside Next.js's own bundler and isn't even a listed dependency — Next.js provides it implicitly. `vitest.config.ts` aliases it to `test/server-only-stub.ts` (an empty module) so any test importing the real, unmocked version of these files resolves cleanly. Needed the first time a test imported the real `lib/notifications.ts` rather than a mocked stand-in for it.

**Remaining gap:** `notifyHostOfNewLead` and `createBooking` (the legacy direct-booking path) don't yet have coverage — both lower-risk than what's covered so far.

Always run `npm run type-check` before pushing — it caught a real, already-live scope error in `components/AuthProvider.tsx` during this suite's own setup (see §11).

## 10. API Rate Limits (Current)

| Endpoint | Limit | Rationale |
|---|---|---|
| `/api/contact` | 5 requests / 15 min / IP | Prevent spam relay abuse of the Resend quota |
| `/api/ai-chat` | 20 requests / hr / IP, 20 messages/2000 chars per request | Prevent Groq credit exhaustion via open, unauthenticated access |
| `/api/agent-search` | 30 requests / hr / IP | Same rationale, higher ceiling for legitimate browse behavior |

Rate limiting is in-memory and per-Vercel-instance — it resets on redeploy and does not coordinate across instances. Acceptable at current scale; would need a shared store (e.g., Redis, Firestore-backed counter) before it could be relied on at meaningfully higher traffic.

## 11. Known Regressions & Lessons (Historical Record)

Kept deliberately, not scrubbed, because the pattern is instructive for future work on this codebase:

- A CSP header change once silently broke image loading and file uploads platform-wide by omitting domains (`api.cloudinary.com`, `res.cloudinary.com`) that were actively used elsewhere in the same `next.config.mjs` file — the fix existed four lines away (`remotePatterns`) the entire time. **Lesson:** any CSP change must be diffed against the existing `remotePatterns` allowlist in the same file, not written from assumption.
- A singular/plural routing bug (`/venue/` vs. the real `/venues/`) was introduced and then only partially fixed across multiple passes — a naive grep search missed instances where the bad string sat between two template-literal interpolations rather than next to a quote character. **Lesson:** verify a "fix everything" claim with a broad substring search, not a pattern that assumes formatting.
- `middleware.ts` was added assuming a `/login` page route existed; it did not — this app's actual auth pattern is an in-page modal. The middleware was correctly deleted rather than patched around a wrong assumption. **Lesson:** verify the target of a redirect exists before writing the redirect.
- A multi-admin fix to `components/AuthProvider.tsx` referenced a `const` (`tokenResult`) outside the `try` block it was declared in — a real TypeScript scope error that shipped to `main` and sat there undetected (Vercel's build would have caught it on the next deploy, since `next build` type-checks by default). Found only when `npx tsc --noEmit` was run as part of setting up the test suite. **Lesson:** `npm run type-check` should run before every push, not just when something prompts it — it was already documented as a habit (`docs/README.md`'s own DEPLOYMENT.md notes this) but wasn't actually followed here.

## 12. Dependency Security

`npm audit` flagged 13 vulnerabilities (2 high) at the time of the test-suite work in §9. Resolved without breaking changes:
- **Next.js** bumped `16.2.1` → `16.2.10` — a patch-level release within the same minor version, resolving the high-severity Server Components DoS and cache-poisoning advisories. (Two of the advisories in this range — Middleware/Proxy bypass, CSP-nonce XSS — don't apply to this app regardless of version: there is no `middleware.ts`, and the CSP header uses a static directive list, not per-request nonces.)
- **`nodemailer`** removed entirely — confirmed a direct dependency that was never actually imported anywhere in `app/`, `lib/`, or `components/`. Email delivery goes through Resend's API directly (`app/api/contact/route.ts`); this was leftover from an earlier architecture, not live code. Removing an unused dependency is strictly safer than patching one that isn't reachable.
- **`quill`** (via `react-quill-new`, used in the blog editor) patched via the non-forced `npm audit fix`.

**Deliberately deferred, not silently ignored:** the remaining 12 vulnerabilities (all moderate/low) trace to a single root cause — an outdated `uuid` version deep in `firebase-admin`'s Google Cloud SDK dependency chain (`teeny-request` → `retry-request` → `@google-cloud/storage` → `firebase-admin`). The only available fix is a `firebase-admin` major version bump (13 → 14), which is a different risk category than the patch-level fixes above — this SDK underlies every security-critical piece of code audited and built this session (`adminAuth`, `adminDb`, custom claims, all Firestore transaction logic). A major bump here needs deliberate, tested verification against that full surface before shipping, not a blind `--force`. Run `npm audit` periodically to check whether a non-breaking path opens up (e.g., if `firebase-admin` backports a fix to its 13.x line).

## 13. Technical Risks & Debt

| Item | Severity | Notes |
|---|---|---|
| ~~No automated tests~~ | — | **Resolved** — see §9. 39 tests covering `isValidUTR`, `calcBookingAmounts`, `submitUTR`, `confirmBooking`, `cancelBooking`, and `linkAnonLeadToRealUser`. |
| `pending_utr` exists as both a `LeadStatus` and (separately, unused) a `BookingStatus` value | Low | Naming overlap between two different state machines is a readability trap for future contributors |
| ~~Sitemap does not filter by real per-city inventory~~ | — | **Resolved** — `getProgrammaticSeoEntries()` now checks real inventory (one query, not 31) before submitting a city URL, matching the `noindex` behavior on the pages themselves. |
| ~~`agents/`, `council/`, `knowledge/` empty scaffolding~~ | — | **Resolved** — designed and populated per Kautilya's Arthashastra (see `knowledge/arthashastra.md` for full sourcing); no longer empty files. |
| ~~Single hardcoded admin email~~ | — | **Resolved** — multi-admin via Firebase custom claims (`app/actions/admin.ts`, `/admin/team`), with the original email retained only as a bootstrap fallback. |
| `firebase-admin` major version bump deferred (§12) | Low-Medium | Would resolve the remaining 12 moderate/low `npm audit` findings, but needs deliberate testing against the full security-critical surface first |
| 32 `react-hooks/*` lint errors (`set-state-in-effect`, `purity`, `static-components`, `immutability`) | Low-Medium | Newly-stricter rules in modern `eslint-plugin-react-hooks`, surfaced only once `npm run lint` was fixed (see §14) — not newly-introduced bugs, code that predates any standard ever actually checking for this pattern. Each needs individual review (the "correct" fix varies per callsite — derive during render, move to an event handler, etc. — not a mechanical transform). CI's lint step runs `continue-on-error: true` until this is done deliberately. |

## 14. Tooling Incident: ESLint Never Actually Ran

`npm run lint` (`next lint`) failed outright with an unrelated argument-parsing error on every invocation. Bypassing that wrapper and running `eslint .` directly surfaced the real issue: `TypeError: Converting circular structure to JSON`, crashing inside `@eslint/eslintrc`'s legacy config validator. This is a widely-documented, actively-tracked ESLint/Next.js ecosystem bug (`eslint/eslint#20237`, confirmed by the Next.js team in `vercel/next.js#85244`) — the config's `FlatCompat.extends("next/core-web-vitals", "next/typescript")` transitively pulls in modern flat-config exports from `eslint-plugin-react`, `eslint-plugin-react-hooks`, and `@typescript-eslint` that self-reference their own plugin object; `FlatCompat`'s legacy validation path tries to `JSON.stringify` that structure to produce error messages, which can't serialize a circular reference.

**Practical consequence:** this means ESLint had never successfully completed a run in this repository's history before this was found — every lint finding in §13 (and the 215 remaining `no-explicit-any`/`no-unused-vars` warnings) was genuinely invisible until now, not previously seen and ignored.

**Fix:** `eslint.config.mjs` rebuilt to construct the config natively from each plugin's own flat-config export (`nextPlugin.configs["core-web-vitals"]`, `reactPlugin.configs.flat.recommended`, `reactHooksPlugin.configs.flat.recommended`, `tseslint.configs.recommended`), with zero `FlatCompat` involvement — verified this replicates exactly what `eslint-config-next`'s own `dist/typescript.js` does internally, just reached without the bridge that crashes. 21 of the 53 errors found on the first successful run were safe, mechanical fixes (`prefer-const` via `--fix`, `react/no-unescaped-entities`, `@next/next/no-html-link-for-pages`) and are already resolved; the remaining 32 are the `react-hooks/*` items tracked above.

## 15. Glossary

See [PRD.md §12](./PRD.md#12-glossary) for product-facing terms. Technical-only terms:

| Term | Meaning |
|---|---|
| **Admin SDK** | Firebase's server-side SDK, used in Server Actions — bypasses client security rules; authorization must be checked explicitly in code. |
| **`cache()`-wrapped** | A data-fetching function wrapped in React's `cache()`, deduplicating identical calls within a single request (used to avoid double Firestore reads between `generateMetadata` and the page component). |


## 16. Legacy Venue Claims, Evidence Review & Serialization (2026-11)

**Implementation status:** proposed in draft PR #53; not merged or deployed as of 1 November 2026. This section records the intended as-built contract for that change and must not be read as a Production capability until the PR passes CI, is merged, and a matching deployment is verified.

### 16.1 Discovery boundary

- Guest-facing venue list/detail endpoints continue to exclude ownerless inventory.
- Authenticated host discovery uses `GET /api/host/claimable-venues?q=...`; require a valid session and verified email before searching. Both discovery and detail are rate-limited by account and IP; the claim-request action also enforces three requests per account per hour and twelve per IP per hour, failing closed if the limiter is unavailable.
- Search is prefix-based, bounded to 3–80 characters and 20 results, and rate-limited per account and IP. Responses contain only venue name/type/city/state and stable ID.
- The separate `GET /api/host/claimable-venues/[id]` endpoint returns the minimum context required to identify a candidate; it does not return street address, prices, images, owner contacts, payout details, status, verification metadata or internal audit fields.
- Both endpoints exclude soft-deleted, owned and non-claimable records, plus records with active bookings or active guest inquiries/quotes. Responses are private/no-store. Rate-limit storage failure returns service unavailable rather than bypassing controls. Rate-limit keys are persisted as versioned SHA-256 digests, not raw account/IP values; malformed or empty database `RETURNING` rows are treated as storage failures.

### 16.2 Request and approval state machine

1. A signed-in, verified-email claimant submits a request with a declared authority relationship and a required declaration checkbox confirming they can provide independent authority evidence. The request form collects no free-text note or identity-document content.
2. The server revalidates the canonical Supabase UID profile and locks the venue row. At approval, the current Supabase Auth user must still have the same verified email as the canonical profile; the locked profile email is compared again before assignment.
3. The request is appended to `moderation_logs` as `venue_claim_request`; no `owner_uid`, owner contact, UPI, role, listing status or booking permissions change.
4. A privileged administrator reviews an independently retained evidence/case reference and records an append-only `venue_claim_review` event with an explicit decision, decision reason, evidence reference and persisted `evidenceReviewed=true` attestation. The same attestation is copied into `audit_log`.
5. Approval re-locks and re-checks the request, venue and claimant; blocks active bookings/inquiries; assigns the verified claimant UID; clears legacy owner phone and UPI; sets listing status to `pending` and `verified=false`.
6. The host role is synchronized through the trusted Supabase Auth Admin API. Publication is a separate moderation decision and cannot be inferred from claim approval.
7. Rejection leaves venue ownership and publication state unchanged.

### 16.3 Transaction lock order

To prevent a new guest inquiry/payment from racing an ownership transfer, workflows touching a venue and its dependent leads/bookings use a consistent parent-first lock order:

- New inquiry: lock venue row, revalidate publication/owner/capacity, then insert the lead in the same transaction.
- Quote submission: read the lead's venue pointer without locking; lock venue; lock lead; revalidate ownership/publication and quote state; then write quote state.
- UTR submission: read the lead's venue pointer without locking; lock venue; lock lead; revalidate both; then insert booking and ledger events.
- Claim request/approval: lock venue before checking dependent active bookings/leads and before ownership changes.
- Admin ownership recovery: lock venue, then active bookings and leads; require a reason and append a privileged audit record in the same transaction.
- Admin booking status/amount/archive mutations: read the booking's venue and lead pointers without locking; lock venue; lock lead (when present); lock booking; lock `utr_ledger`; then revalidate the pointers and apply the change. Lead reconciliation runs only when no other active booking remains for that lead.

Any new workflow that creates or transitions a lead/booking must preserve this order. Row locks must not be treated as substitutes for database constraints; the active-booking uniqueness invariant remains independently enforced at the database layer.

### 16.4 Evidence and trust limitations

- The claimant request stores only the authority relationship and a fixed server-generated declaration statement; it does not collect free text, uploads, identity-document numbers, bank details or passwords.
- The administrator approval form requires an explicit evidence-review attestation plus an internal evidence/case reference and review notes. The reference is not itself proof and is not checked against an in-product evidence vault. Private evidence storage, malware scanning, reviewer access controls, retention/deletion, appeal and revocation workflows remain separate work.
- A claim approval is an ownership decision based on reviewed evidence; it is not an identity badge, physical inspection, legal title guarantee, safety certificate, government accreditation or publication approval.
- A listing remains unpublished until the independent publication review is complete.

### 16.5 Administrative lead triage

- The admin lead queue's “Prepare WhatsApp” control only creates a prefilled external WhatsApp link. Citiviser does not send WhatsApp messages automatically.
- The lead remains `new` until the administrator returns after sending the message and explicitly confirms it.
- `PATCH /api/admin/leads` accepts only `new → pinged`, requires the explicit `confirmedSent=true` confirmation, and enforces a 4 KiB request-body limit.
- The mutation resolves the lead's venue pointer, locks the venue row, validates that it is non-deleted, published and host-owned, then locks the lead and rechecks its current status before updating.
- The status update and `lead.admin.whatsapp_marked_sent` audit event commit in the same transaction. A stale status, ownerless/unpublished venue or missing lead is rejected.
- This keeps lead triage consistent with the same parent-first venue → dependent lead lock order used by inquiry, quote, UTR and claim workflows.

### 16.5 Release verification

The branch must pass unit tests, lint, type-check, production build, dependency audit gates and browser smoke/responsive tests. Production deployment and Supabase state must be verified independently after merge; GitHub CI success alone does not prove the workflow is live.
