# R-06.1 Root Cause and Dependency Graph

**Date:** 2026-12-16
**Branch:** `r06.1-corrective-2026-12-16`
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`

## 1. Root-cause clusters

### RC-1 — Transaction boundaries and ordering were inconsistent (F-041, F-044, F-045, F-046, F-048)

**Symptoms:** concurrent admin cancel/delete could deadlock or leave stale leads; delete rewrote payment evidence; amounts could change after payment; audit writes used a separate connection and could be lost after commit.

**Root cause:** booking mutations each locked rows in a different order, performed state checks outside policy, used best-effort audits outside the transaction, and treated delete as a destructive cleanup that rewrote related rows.

**Fix:** centralized booking policy (`lib/bookingStateMachine.ts`), one lock order (`booking → utr_ledger → lead`) across `updateBookingStatus`, `updateBookingAmount`, `hardDeleteBooking`; mandatory `auditTx` using the transaction handle; archive-preserving delete; lead reconciliation inside the same transaction.

**Dependency chain:**
`dbAtomic transaction` → `lock booking FOR UPDATE` → `lock ledger FOR UPDATE` → `policy check` → `state/ledger update or archive` → `lead reconcile` → `auditTx insert` → commit.

**Evidence:** unit tests, lock-order action tests, real PostgreSQL 4/4 experiments (8 concurrency rounds), CI PG16 concurrency step.

### RC-2 — Destructive parent deletion bypassed relational history (F-042)

**Symptoms:** deleting a venue physically deleted it and `ON DELETE CASCADE` removed leads.

**Root cause:** hard delete did not check dependent business records; FK cascade was the only guard.

**Fix:** `hardDeleteVenue` locks venue and checks leads/bookings/reviews; archives when any exist; only pristine venues are physically deleted; auditTx.

**Dependency:** admin delete UI → `hardDeleteVenue` → venue lock → dependency check → archive/delete → audit.

### RC-3 — Admin trust boundaries were self-referential (F-047, F-036)

**Symptoms:** admin-created venues were owned/published/verified by the same admin; publish auto-verified; bootstrap admin match did not require a verified email claim.

**Root cause:** convenience actions acted as if an admin was a genuine venue owner, and trust was inferred from an unverified email string.

**Fix:** seeds are `unclaimed`, ownerless, unverified; publish requires a non-admin `ownerUid`; verify requires reason ≥8 chars; bootstrap requires verified email claim from signed identity. Hard-coded fallback/aliases remain until owner policy decision (F-036).

**Dependency:** owner identity → venue ownership → publish/verify eligibility; admin action → auditTx.

### RC-4 — Admin dashboard hid infrastructure failures (F-049)

**Root cause:** `getGodModeData` swallowed errors and returned empty arrays, making DB failure indistinguishable from empty data.

**Fix:** log correlation ID + rethrow; admin UI renders failure state. Test added.

### RC-5 — Legacy and unused paths confuse invariants (F-050, F-051)

- `updateBookingUTR` is deprecated and has no callers; UTR ledger is the active path.
- `checkoutDate` is unused; multi-night stays are not implemented. No silent fake implementation added.

### RC-6 — Dependency override not exercised through consumer (F-052)

**Root cause:** override could break Cheerio parsing; no consumer-level test existed.

**Fix:** `lib/cssWhatCompatibility.test.ts` verifies version 8.1.0 and selector behavior through Cheerio.

## 2. Dependency graph (release blockers)

```
Production DB drift (F-025)
  ├── migrations 0007–0011 pending
  ├── collision risk on venues_slug unique (duplicate groups)
  ├── grants/RLS convergence (F-027) depends on 0009/0010
  └── restore rehearsal (F-026) depends on backup/PITR (currently none)
          └── release rollback safety BLOCKED

Owner identity / auth policy (F-036, F-022)
  ├── remove hard-coded bootstrap fallback/aliases
  ├── Supabase Auth URL/redirect/provider confirmation
  └── authenticated /admin verification (F-028)
          └── admin trust acceptance BLOCKED

Vercel Preview isolation (env targets)
  ├── preview auto-deploy observed for branch pushes
  ├── DATABASE_URL observed production-only
  └── full env-target audit incomplete
          └── Draft PR / preview-based CI intentionally not used

GitHub main governance (F-039)
  └── branch protection + required checks absent
          └── merge/deploy control BLOCKED

Media/editorial (F-021, F-029)
  ├── Cloudinary preset unsigned
  └── 121 journal covers lack genuine art
          └── editorial acceptance BLOCKED

Product data (F-038)
  └── public venue catalogue empty
          └── venue-detail acceptance not possible
```

## 3. Corrective dependency order

1. Corrective code + tests + branch CI (done on isolated branch; CI result in CI report).
2. Owner/DB review of migrations `0007`–`0011` on a production clone with backup/restore rehearsal.
3. Supabase platform hardening and least-privilege convergence.
4. Owner auth policy cleanup (remove bootstrap fallback/aliases) + authenticated admin verification.
5. GitHub branch protection.
6. Controlled merge and deployment only after explicit owner approval.
