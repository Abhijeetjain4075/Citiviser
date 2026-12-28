# R11 — Trust and safety verification review

**Scope:** venue ownership claims, verification labels, evidence handling, appeals and suspension.
**Rule of the work:** Citiviser never treats one "verified" badge as proof of several facts.
**Status:** implemented on the working branch with unit and migration tests. The whole flow (record a fact, refuse a missing second reviewer, reveal a reference with an audit row, suspend, host appeal, reinstate) was also exercised in a browser against a disposable local stack. Nothing was deployed, no production claim was approved, no document was uploaded and no Cloudinary asset was touched.

---

## 1. The eight separate facts

Defined once in `lib/verification.ts` and enforced by migration `0023_venue_verification_review.sql`.

| Fact | Question it answers | Evidence basis | Reviewer | Recheck | Public wording when approved |
|---|---|---|---|---|---|
| `account_email` | Does the account holder control a confirmed email? | Provider confirmation only | Identity provider (Supabase Auth) | 365 days | "Email address confirmed by the sign-in provider" |
| `property_existence` | Does the property exist at the stated address? | Registry title, tax/municipal record, utility record | Administrator | 365 days | "Property existence checked against a public record" |
| `listing_information` | Did a human review copy, capacity and amenities? | Site visit report, utility record, photo licence | Administrator | 180 days | "Listing details reviewed by Citiviser" |
| `ownership_authority` | Is the claimant the legal owner? | Registry title, tax/municipal record, company registry extract, government identity document | Administrator | 365 days | "Ownership authority reviewed by Citiviser" |
| `delegated_authority` | May a representative act for the owner? | Signed authority letter, company registry extract | Administrator, after counsel/product approval | 365 days | "Representative authority reviewed by Citiviser" |
| `physical_inspection` | Did a Citiviser representative visit? | Site visit report | Administrator | 365 days | "Property visited by a Citiviser representative" |
| `image_rights` | Did the host record a right to use the photos? | Photographer licence, photo metadata record | Administrator | 730 days | "Photo usage rights recorded" |
| `payment_verification` | Did Citiviser verify that money moved? | None. Never checked. | None | — | Not shown |

Hard rules in code:

- A verified email address is not ownership proof. `account_email` has no administrator approver and no ownership evidence type.
- A host declaration is not independent proof. `self_declaration`, phone, email and listing-ID knowledge are not evidence types.
- An AI score is not evidence. No fact accepts an AI output as evidence, and `verified` is never set by AI text or AI enhancement.
- `payment_verification` cannot be approved at the database level: `status <> 'approved' OR fact NOT IN ('account_email','payment_verification')`.

## 2. Delegated authority

`DELEGATED_AUTHORITY_POLICY` in `lib/verification.ts`:

- off by default (`TRUST_DELEGATED_AUTHORITY_APPROVED` must be `true` after counsel or product approval);
- `grantsOwnerRole: false` and `delegatedAuthorityGrantsOwnerRole()` always returns `false`;
- the claim/tranfer workflow still accepts only a legal owner (`authorityRelationship = "owner"`);
- a representative may only receive a `delegated_authority` record, which is a public label and a case record, not owner-level permissions, payout control or ownership transfer.

No owner-level permission is given to an agent by default.

## 3. Evidence handling

- There is **no document upload** in the claim form, the trust review form or the host appeal form. This is deliberate.
- The administrator records the **evidence type** and an **internal case reference**. The document stays in the restricted case system.
- `case_reference` format: 6–160 characters of letters, digits, `. _ : / -`; a value containing `://` (a pasted link) is refused by both the validator and the database check.
- Case references are not selected by the admin queue. The queue exposes only a "Reveal (audited)" button. `revealEvidenceReference` writes `venue.verification.evidence_accessed` to `audit_log` before it returns the value; if the audit write fails, the reference stays hidden.
- Retention (`lib/retention.ts`, daily cron `/api/cron/retention`): after 365 days the case reference is set to `NULL` and `evidence_purged_at` is stamped. The decision, fact, reviewer, dates and rationale remain. Audit rows follow the existing 365-day policy.
- Deletion: verification rows are append-only decisions. A new approval revokes the previous approval for that fact. Ownership transfer and reinstatement revoke affected approvals; they never delete rows. Suspension deletes nothing.

## 4. Human review record

Every decision stores: `fact`, `status`, `reviewer_uid`, `reviewer_email`, `reviewed_at`, `decision_reason`, `evidence_type`, `case_reference`, `recheck_at`, optional `second_reviewer_uid`/`second_reviewed_at`.

Constraints in migration 0023:

- approved row must have evidence type, case reference, reviewer, reviewed date, recheck date and a rationale of at least 20 characters;
- second reviewer must differ from the first;
- one current approval per `(venue_id, fact)` through a partial unique index.

The action `recordVerificationDecision` also requires an explicit evidence-review attestation and a conflict-of-interest declaration. It refuses a decision on a listing the administrator owns (moderator conflict).

**Dual review:** `OWNERSHIP_DUAL_REVIEW_RULE` requires two different active administrators when the listing still carries legacy host email, phone or UPI details. One function, `resolveSecondReviewer()` in `lib/verification.ts`, runs the whole rule for both the trust action and the ownership claim approval, so the wording and the checks cannot drift. A same-person second reviewer is refused; a non-administrator second reviewer is refused.

## 5. Ownership transfer

On approved claim (`app/actions/venueClaims.ts`):

1. claimant identity is the audited verified Auth identity, not a client field;
2. administrator must give evidence type, case reference, attestation, conflict declaration and (when required) a second administrator;
3. old `ownership_authority`, `delegated_authority`, `listing_information`, `physical_inspection` and `image_rights` approvals are revoked;
4. a new `ownership_authority` record is written with a 365-day recheck date;
5. legacy `owner_phone` and `host_upi_id` are set to `NULL`; `owner_email` is replaced with the new claimant's audited email (the legacy email is not carried over);
6. `status = 'pending'`, `verified = false`: the listing must pass publication review again;
7. moderation event, verification row and audit row commit in one transaction.

## 6. Public trust labels

`publicTrustLabels()` emits only approved, non-expired facts, in a fixed order. The projection in `db/repo/venueVerification.ts` selects `fact`, `status`, `reviewedAt`, `recheckAt` only.

The venue page shows:

- one line per separate fact that was checked and is current;
- a closed "What is not checked" list, worded as "Not checked by Citiviser: whether …";
- the preamble "Each label names one separate check Citiviser completed. A label is not a guarantee about anything else."

The generic "verified" wording on the page now says "Listing review recorded", not a certificate. Claim pages (ownerless) show no trust section, no Offer and no index metadata.

Internal notes, reviewer identity, evidence type and case reference are never rendered. SEO metadata and AI answers do not read these fields. `CITIVISER_DOES_NOT_VERIFY` is also displayed to administrators and states plainly that payment, refund, physical condition, photo accuracy, price, availability and government approvals are not verified.

## 7. Appeals, disputes and suspension

- `venue_trust_cases` records `appeal`, `dispute` and `suspension` cases with summary, status, opener, assigned reviewer, resolution reason and dates.
- Hosts open an appeal or dispute at `/host/trust`. Only the listing owner (or support) may open one; three per hour; no document upload.
- `suspendVenueForTrust` sets `status='inactive'`, `verified=false` and opens a `suspension` case. Every verification row, moderation event and audit row is preserved. Public pages and feeds stop showing the listing because the public predicate requires `published`.
- `resolveVenueTrustCase` closes the case with a rationale. Reinstatement returns the listing to `pending` with `verified=false`; old labels stay revoked even if the reinstated case was opened against a suspension.
- Every suspend/resolve/access action writes an `audit_log` row with actor, IP, user agent and metadata.

## 8. Administrator checklist

Before approving `ownership_authority`:

1. Open the claim request. Confirm the claimant profile is canonical and the request email came from the immutable audit snapshot.
2. Confirm no conflict: you do not own, work for, or have a family/financial link to the claimant or property.
3. Open the evidence in the restricted case system. Match the legal owner name and the property address.
4. Select the evidence type. Enter the internal case reference (never a document, ID number, bank detail or link).
5. Confirm the claimant can supply authority; do not accept email, phone, listing ID, self-declaration or an AI score as proof.
6. If legacy contact data remains, name a second active administrator. They must review independently.
7. Write at least 20 characters that say what you reviewed and why it is sufficient.
8. Approve. Check the listing is `pending` with `verified=false` and old labels revoked.
9. For a label-only decision, apply the same steps in `/admin/trust`; never approve `payment_verification` or `account_email`.
10. To stop a suspicious listing, suspend it and record the suspicion. Do not delete evidence.

## 9. Adversarial test coverage

| Scenario | Control | Test |
|---|---|---|
| Impersonation by another user | Auth email + canonical UID + audited request email rechecked at approval | `app/actions/venueClaims.test.ts` (email change, missing/duplicate audit snapshot, noncanonical UID) |
| Shared email | Claim email must come from exactly one audit event for the exact request/UID/venue; live Auth recheck | `analysis in lib/venueClaimAudit.ts`, claim tests |
| False representative | Claim workflow accepts legal owner only; delegation is a separate fact with no owner role | `venueClaims.test.ts` representative rejection; `verification.test.ts` delegation |
| Changed auth email after request | `assertVerifiedAuthIdentity` immediately before approval | `venueClaims.test.ts` |
| Stale UID / deleted profile | canonical `id == supabaseUid`, not deleted, re-locked in transaction | `venueClaims.test.ts` |
| Owner death / business transfer | Manual case: claim only on ownerless rows; trust case + appeal path; no automatic transfer | `venueTrust.test.ts` appeal/suspension/resolve; claim lock tests |
| Conflicting claims / same listing twice | Venue row lock; pending request blocks a second request | `venueClaims.test.ts` duplicate request |
| Claim during active inquiry/booking | Active booking and lead lock and refusal; manual support review | `venueClaims.test.ts` active reservation |
| Moderator conflict of interest | Owner conflict and claimant self-approval refused; conflict declaration required | `venueClaims.test.ts` self-approval; `venueTrust.test.ts` self-review |
| Evidence deletion | Case reference purge after 365 days; audit 365 days; case rows retained; suspension deletes nothing | `db/migrations/0023...test.ts`, `lib/retention.ts` |
| Reviewer account demotion | Admin check reads live Auth on every action (`authorizeAdmin`, risk `high`/`moderate`) | existing `lib/adminAuthorization.test.ts` |
| Payment misread as verified | Fact cannot be approved; public labels omit it; "does not verify" list | `verification.test.ts`, `venueTrust.test.ts` |
| Expired label stays public | `isVerificationCurrent` hides expired approvals | `verification.test.ts` |
| Internal data leak | Public projection and labels carry no reviewer/case/reason | `verification.test.ts` |
| Transfer keeps legacy contact | phone/UPI cleared, email replaced, status pending, labels revoked | `venueClaims.test.ts` approval assertions |

## 10. What Citiviser does not verify

- that the property exists, unless a `property_existence` label is current;
- that the photos show the property today, or that the host owns the photos;
- the physical condition, safety, fire, licensing or government approvals;
- prices, availability, amenities or capacity;
- that any payment or refund moved between guest and host;
- that a representative is honest beyond the reviewed authority letter;
- that an email address belongs to an owner.

## 11. Known limits in this change

- Evidence documents are deliberately not uploaded; the restricted case system is an external control. Citiviser stores the type and reference only.
- A second reviewer is recorded, but the second administrator's independent review is an operational control; the system cannot prove two people looked at one document.
- The public badge uses the existing `venues.verified` publication-review flag for the "Listing review recorded" line; separate fact labels are the authoritative trust output.
- `TRUST_DELEGATED_AUTHORITY_APPROVED` is not set here. Counsel/product approval has not been given.
- No production migration, claim, document upload, Cloudinary change or identity-provider change was made.
