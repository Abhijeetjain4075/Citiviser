# R-06 Root Cause and Dependency Graph

**Date:** 2026-12-16
**Scope:** Cross-layer causes behind R-01–R-06 findings, blast radius, and the corrected architecture on branch `r06-final-acceptance-2026-12-16` (`fc975e4`).

## 1. Shared root causes

| Root cause | Findings affected | Why it matters |
|---|---|---|
| **RC-1 Out-of-band schema history and drift** — production schema was built partly by direct pushes/manual DDL; `0007` effects exist without a history row; `0007`–`0011` pending; types/columns/indexes differ; no FK/CHECK constraints in production. | F-025, F-026, F-027, F-031 (FK behavior), F-037 | Migration artifacts and production truth diverge; restore and constraint guarantees cannot be accepted from repository SQL alone. |
| **RC-2 Database/platform ownership boundary** — free-plan Supabase had no restorable backup; broad default ACLs come from `postgres`/`supabase_admin`; API exposure and Auth/SSL settings need owner console access. | F-021, F-022, F-023, F-024, F-026, F-027, F-039 | Code changes cannot fix these; they need owner credentials/approval and change control. |
| **RC-3 Admin identity split-brain and permissive bootstrap** — client metadata, proxy, server auth, and bootstrap email checks evolved separately; fallback email and email-only claim matching remain; no live owner session verified. | F-028, F-036, plus F-032 (fabricated `"admin"` author) | A page can be protected server-side yet admin actions can fail or trust the wrong identity. Fix requires one server authority and verified owner session. |
| **RC-4 Admin mutation side effects treated as independent writes** — booking delete removed ledger rows to satisfy FK; venue/booking deletes were multi-statement non-atomic; errors swallowed; lists ignored soft deletes. | F-031, F-033, F-034, F-035 | Violated payment-evidence invariants and could leave partial data or invisible failures. |
| **RC-5 Media provenance and quota controls** — placeholders reused instead of genuine covers; unsigned Cloudinary preset with public cloud/preset; upload validation distributed. | F-012, F-021, F-029 | Placeholder HTTP 200 is not genuine imagery; public unsigned uploads can burn quota. |
| **RC-6 Release-gate drift** — dependency advisories accumulated while `continue-on-error` audit steps were enforced only at the final gate; branch protection absent. | F-030, F-037, F-039 | CI red on main and merge controls absent; a green build does not imply release safety. |
| **RC-7 Documentation/implementation age gaps** — archived audits describe old architecture; first-prompt response missing; old migrations/routes retired. | Evidence gaps across R-01/R-03/R-05, F-007/F-009 | Must distinguish retired features from unresolved defects. |

## 2. Architecture and trust boundaries (current/corrected)

```text
Browser (untrusted UI only)
  │  Supabase SSR cookies; no client-authoritative role
  ▼
proxy.ts ── verified Supabase claims (getClaims) + shared bootstrap helper
  │        protects /admin, /host/*, /guest, /booking, /notification
  ▼
Next.js Server Actions / API routes
  │  requireAdmin / requireAuth / requireApiAuth / checkCronAuth
  │  strict zod schemas + bounded body reader + rate limits
  ▼
Server-only data layer
  ├─ dbAtomic(tx) ── bookings, UTR ledger, venue/booking deletes
  ├─ Drizzle repositories ── explicit column projections
  └─ lib/safeUrl (DNS pin/TLS/redirect guard) + lib/imageHosts
  ▼
Supabase PostgreSQL (owner server connection)   Cloudinary (media)
                                                Groq (server-only AI)
```

## 3. Critical data-flow traces

### 3.1 Booking deletion and UTR ledger (F-031, F-034)

1. Entry: admin form `deleteBooking` in `app/admin/page.tsx` → `verifySuperAdmin()` → `requireAdmin()`.
2. Input: booking ID string from form.
3. Validation/auth: server action guard; ID non-empty.
4. Data access: `hardDeleteBooking` in `db/repo/bookings.ts` runs `dbAtomic`.
5. Transaction: selects `utr_ledger` by `booking_id`.
   - If ledger exists: update ledger `status='rejected'`, update booking `status='cancelled'`, `deletedAt`, reason. No ledger delete. Notifications remain linked.
   - If no ledger: delete booking; DB sets notifications `booking_id` NULL.
6. Failure: any statement throws → transaction rollback; action logs and rethrows generic error.
7. Visible response: admin list filters `deleted_at IS NULL`.
8. Retry/concurrency: repeated delete finds soft-deleted booking/no ledger rows and is harmless; ledger PK/booking FK still prevent reuse. **Not yet tested on real PostgreSQL** (F-037).

### 3.2 Venue hard delete (F-034)

Entry `deleteVenue` → `verifySuperAdmin` → `hardDeleteVenue` inside `dbAtomic`: delete `venue_reviews`, then `venues`. A booking FK `RESTRICT` or any failure rolls back review deletion. Test `db/repo/venues.delete.test.ts` verifies both deletes and error propagation.

### 3.3 Admin blog publish (F-032, F-035)

Entry `publishBlog` → `verifySuperAdmin` returns admin `{uid}` → validates title/body length/topic → category whitelist → cover upload with MIME/size check → `createBlog` policy gate → `authorUid: admin.uid` (FK `blogs.author_uid → users.id`). Policy/DB errors rethrow; paths `/admin`, `/blog`, `/` revalidate.

### 3.4 Admin authorization (F-028, F-036)

- Server authority: `lib/auth.ts` verifies Supabase claims via `jose`/Supabase, mirrors profile into `users` and fails closed if mirror fails. `requireAdmin()` requires `app_metadata.role === "admin"` or `isBootstrapAdmin(payload.email)`.
- `proxy.ts` / `lib/authCookies.ts`: one shared helper, normalized email comparison. **Residual:** helper includes env variants plus hard-coded fallback email and does not require a verified-email claim flag for bootstrap matching. A signed token for that exact email is still required; unsigned client flags are not trusted. Owner must verify environment and account claims before removing the fallback (F-036).
- `/api/auth/admin-status` requires admin and returns booleans only, `no-store`, failing closed on profile mirror. Production anonymous response `401 {"isAdmin":false}` is denial only, not proof of admin access.

### 3.5 API/AI/outbound requests (F-005, F-011, F-012)

- All AI provider keys are server-only; endpoints require auth and rate limits; no arbitrary SQL/network tools found.
- User-controlled outbound URLs go through `lib/safeUrl.ts` (HTTPS, DNS resolution/public IP rejection, redirect validation, pinned agent). Image hosts go through `lib/imageHosts.ts`.
- Residual: AI endpoints are authenticated-user accessible with quotas (not admin-only); admin cover upload still uses unsigned Cloudinary preset (F-021).

### 3.6 CI and release (F-030, F-039)

GitHub Actions `validate` runs locked install, production audit, full audit (high), tests/coverage, lint, typecheck, build, then enforcement step that fails if any prior audit step failed. Migration-contract/schema-replay/E2E are separate jobs. Advisories caused the enforcement failure at `499880e`. Overrides now clear both audits locally. `main` has no protection/rulesets, so pushes are not gated.

## 4. Blast radius

| Layer | If unfixed |
|---|---|
| UTR ledger | Destruction of payment references allows replay/indisputable evidence loss. |
| Booking/venue delete | Partial deletes; review/venue inconsistency. |
| Admin blog author | Blog publish failure due FK; false author identity. |
| Auth/bootstrap | Risk of wrong account receiving admin if email claim/fallback is misconfigured; no owner live proof. |
| Database/backup | Catastrophic unrecoverable data loss; migrations/constraints cannot be safely applied. |
| CI/governance | Vulnerable dependencies or unreviewed changes can reach production. |
| Media/content | Placeholder/demo imagery misrepresents editorial quality; unsigned uploads burn quota. |

## 5. Corrected architecture assessment

The codebase has **one coherent runtime source of truth** for identity/data: Supabase Auth + server boundary + Drizzle/PostgreSQL; no Firebase runtime imports remain. R-06 fixes the identified admin/UTR/transaction defects on the branch. The architecture is **not fully accepted** until database constraints/migrations match production, restore is proven, admin production access is verified, and uploads/governance/platform settings are closed.
