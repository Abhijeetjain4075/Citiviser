# Citiviser — Coding Agent Briefing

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
| **Purpose** | Operational brief for an external coding agent (e.g. GLM 5.2) given a task against this repo. Read this before generating any code. |
| **Context** | See [PRD.md](./PRD.md) (what/why), [TRD.md](./TRD.md) (exact specs), [DESIGN.md](./DESIGN.md) (architecture rationale) for full depth. This document is the distilled, must-not-violate subset. |
| **Companion review process** | Output from this workflow gets reviewed by Claude before anything reaches `main`. See "Handoff Format" below for what makes that review fast and reliable rather than a rubber stamp. |

---

## 1. Non-Negotiable Invariants

These aren't style preferences — violating any of them is a regression even if tests pass and lint is clean, because they encode business rules or hard-won fixes for real incidents in this codebase's history.

1. **`platformFee` is always the literal `0`.** Citiviser's entire differentiation is genuine zero commission. Any change that computes a fee, even for "just this one feature," is wrong regardless of how it's justified.
2. **UTR confirmation is always a two-step, two-party process.** A guest submitting a UTR moves a booking to `utr_submitted`, never directly to `confirmed`. Only the host, independently checking their own bank account, can confirm. See `docs/DESIGN.md` ADR-002 — this was a deliberate decision, not an oversight to "simplify."
3. **Venue detail routes are always `/venues/[slug]` — plural.** This exact singular/plural bug has recurred multiple times in this codebase's history (in schema generation, in a city-page link, in the sitemap, in an RSS feed) despite being "fixed." Grep the whole repo for `/venue/` (singular, not preceded by an `s`) before considering any routing change done.
4. **No hardcoded credential values, anywhere, including in documentation or comments.** This repo has had two real incidents of this (a Firebase key and a live Groq key pasted directly into a markdown file). Never type a real API key, service account value, or secret into any file — always reference an environment variable name.
5. **Authentication is an in-page modal (`LoginModal`), never a dedicated `/login` route.** A prior `middleware.ts` was built assuming a login page existed; it didn't, and broke the build. Check `grep -rn "LoginModal" components/` for the established pattern before adding any new auth-gated surface.
6. **No fabricated SEO or structured-data signals.** `aggregateRating` schema only renders with a genuine rating and review count. `noindex` and `FAQPage` schema are gated on real venue inventory existing for a page, not just a city being on the target list. See `docs/DESIGN.md` ADR-004.
7. **Firestore rules, indexes, and Storage rules are a separate deployment target from the Next.js app.** A change to `firestore.rules`, `firestore.indexes.json`, or `storage.rules` does not go live via Vercel — it requires the GitHub Actions workflow (`.github/workflows/firebase-deploy.yml`) to actually run. State this explicitly in your handoff if you touch any of these three files.

## 2. Definition of Done

A task is not complete until all of the following are true — this maps directly to the workflow stages in your own orchestration loop (plan → write → test → debug → fix → repeat → security scan → lint → diff):

- [ ] `npm run type-check` exits clean (no TypeScript errors). This has caught a real, already-shipped build-breaking bug once in this codebase — don't skip it even for a "small" change.
- [ ] `npm test` passes, including all existing tests in `app/actions/booking.test.ts`, `app/actions/admin.test.ts`, `lib/utils.test.ts`, `lib/notifications.test.ts`.
- [ ] **Any new Server Action touching money, authorization, or booking state gets its own tests**, following the existing pattern: a purpose-built Firestore mock (see the top of `app/actions/booking.test.ts` for the reusable harness shape), not a live emulator — this repo has no Java/Firebase-CLI available in its actual dev environment (Android/Termux), so emulator-based testing isn't viable here.
- [ ] No new dead code. If you add a utility function, grep the repo to confirm something actually calls it before leaving it in — this codebase has had multiple confirmed-dead exports (`getRefundAmount`, `nodemailer`, `cn`, `logError`, an entire unreachable `createBooking` path) from exactly this failure mode.
- [ ] If the change affects anything described in `docs/PRD.md`, `docs/TRD.md`, or `docs/DESIGN.md`, update the relevant doc in the same diff. An outdated doc is worse than no doc.
- [ ] Security scan: no new hardcoded secrets (see Invariant 4), no new endpoint without rate limiting if it's publicly reachable and calls a paid/quota-limited API, no new client-side auth check without a matching server-side one (client-side checks are UX only — never the actual security boundary).

## 3. Recurring Failure Patterns (Read This Twice)

Pulled directly from `docs/TRD.md` §11, because a fresh agent without this session's history is exactly who's at risk of repeating them:

- **A CSP header change once broke image loading and file uploads platform-wide** by omitting domains that were already correctly listed four lines away in the same file's `remotePatterns` config. Lesson: cross-check any allowlist-style change against every other allowlist in the same file before committing.
- **The singular/plural routing bug was "fixed" twice and still had instances left**, because the first search pattern used only caught the bug when it sat directly next to a quote character, missing every instance where it was sandwiched between two template-literal interpolations. Lesson: verify a "fixed everywhere" claim with a broad substring search, not a pattern that assumes surrounding syntax.
- **A multi-admin fix referenced a variable outside the scope it was declared in** — valid-looking code that `npm run type-check` catches instantly but a visual read-through does not. Lesson: always run the actual type-checker, don't trust a manual read.

## 4. Handoff Format (What Makes Review Fast, Not a Rubber Stamp)

Package the final output as:
1. A real git diff/patch, not a prose description of changes — Claude reviews the actual diff line by line.
2. A short list of exactly which tests were added or changed, and confirmation both `npm test` and `npm run type-check` were run locally with their exit codes.
3. Explicit callout of anything from Section 1 (Non-Negotiable Invariants) that the change touches, even tangentially.
4. If Firestore rules/indexes/storage rules changed: a one-line reminder that the GitHub Actions workflow needs to actually run (see Invariant 7) — don't let this get silently forgotten again.

**On review rigor:** tests passing and lint being clean are necessary, not sufficient. This session has repeatedly found real bugs that survived exactly those checks — a scope error that shipped past a manual review, a test that would have passed for the wrong reason due to a mocking mistake, dead code that no linter flags because it's syntactically valid. Claude's review step exists specifically to catch the class of bug that "tests pass" doesn't catch: logic that's valid but wrong, code that's dead but harmless-looking, a fix that's locally correct but violates one of the invariants in Section 1. Treat a green CI run as the start of review, not the end of it.
