# Citiviser Audit Remediation Report

**Branch:** `fix/citiviser-audit-remediation`  
**Scope:** Stays and venue discovery, quote requests, booking lifecycle, AI assistance, privacy disclosures, security, dependency health, and CI.  
**Production posture:** Repository changes only. No production database mutation, Cloudinary cleanup, deployment, payment, or booking operation was performed.

## Executive summary

The application has been aligned with its actual operating model: guests request quotes, pay hosts directly by UPI outside Citiviser, submit a UTR reference, and the host checks the transfer against their bank statement before confirming the booking. Citiviser does not process, escrow, settle, or independently verify these transfers. Listing publication and AI output are not represented as proof of property identity, ownership, inspection, accuracy, or date availability.

## Remediations

### Security and data integrity

- Hardened outbound URL fetching against SSRF and DNS rebinding with address validation, pinned destinations, and redirect revalidation; added regression coverage.
- Tightened server-side booking and quote operations around authenticated identity, ownership checks, state transitions, input validation, and UTR replay protection.
- Added bounded request-body parsing, rate limits, safer AI/tool context, and strict public-listing filters where applicable.
- Upgraded vulnerable framework/image dependencies and pinned `react-quill-new` to 3.7.0 with a `quill@2.0.2` override to avoid the affected Quill 2.0.3 release.
- Added GitHub Actions CI for locked dependency installation, production dependency audit, unit tests, lint, type checking, and production build.

### Booking, payment, and AI truthfulness

- Replaced inaccurate payment-success language with “guest reports payment” wording. A UTR is a user-submitted reference, not evidence that funds settled.
- Updated host-facing instructions and dashboard labels to require the host’s own bank-statement check; removed language implying Citiviser processes settlements, maintains a financial ledger, or verifies transfers in real time.
- Clarified that booking requests do not reserve a date or time and that only host confirmation establishes a confirmed booking in the platform.
- Removed the unused electricity-bill/lease upload from the host quote form. The old control uploaded files to Cloudinary but the quote action did not verify or retain the document URL; the new flow no longer collects it.
- Renamed the assistant’s midpoint calculator to an **illustrative price suggestion**. It does not contact the host, send an offer, negotiate, accept, or reject anything.
- Changed AI venue search to enforce the stated budget as a hard ceiling and exclude listings with unknown prices when a budget is specified. Missing listing facts remain unknown rather than becoming zero/default values.
- Removed the booking widget’s fabricated 100,000-guest fallback. Missing, malformed, unsafe, or contradictory maximum capacities are now treated as unknown; regression tests cover these cases.
- Applied Asia/Kolkata-local event-date handling to booking requests and cancellation refund tiers.

### Customer-facing disclosures and platform claims

- Reconciled marketing, metadata, AI prompts, transactional messages, help content, terms, and `public/llms.txt` with direct guest-to-host UPI payments and manual host confirmation.
- Removed or corrected unsupported claims about verified venues, identity checks, instant booking/payment, automated negotiation, zero-fee payment providers, settlements, and “checked” listings.
- Updated the privacy policy to disclose the previous electricity-bill/lease upload, its Cloudinary destination and intended claim-support purpose, the absence of document verification, and the lack of an automatic retention period for legacy uploads.
- Updated the host quote action label and claim notice so a pending claim is not represented as identity or ownership verification.
- Fixed the PWA service-worker registration race and added a navigation-only offline fallback.

## Validation

Final local validation on the remediation branch:

| Check | Result |
| --- | --- |
| `npm test` | Passed — 15 test files |
| `npm run lint` | Passed — 0 errors; 395 warnings remain |
| `npm run type-check` | Passed |
| `npm run build` | Passed |
| `npm audit --omit=dev --audit-level=high` | Passed — 0 production dependency advisories |
| `git diff --check` | Passed |

The full dependency audit still reports **4 moderate findings in the development-only `drizzle-kit`/`esbuild` toolchain**, with no high or critical findings. The registry’s suggested automatic fix requires a major downgrade to `drizzle-kit@0.18.1`, so it was not applied because that could break the current Drizzle schema/tooling. The build also emits upstream Node.js `punycode` deprecation notices; these do not fail the build.

## Production-read-only follow-ups

- Older host proof files or document URLs may remain in Cloudinary or legacy database records. This branch stops new uploads and documents the issue, but **does not delete production assets**. Review the `citiviser/host_kyc` Cloudinary folder and any legacy records under the owner’s retention policy before performing cleanup.
- Confirm `CRON_SECRET` is configured in the production deployment. Protected cron endpoints fail closed when it is absent; no production secrets were read or changed here.
- The lint warnings are non-blocking but should be tracked as technical-debt work.
- Have qualified counsel review the updated privacy and terms language before treating it as legal advice or a final compliance determination.

## Review and merge

Review the complete branch diff against `main` before merging. No deployment or production-data cleanup is included in this change set.
