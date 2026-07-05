# Archivist — Documentation & Institutional Memory

**Source:** Arthashastra, Book II, Chapter VII "Keeping up Accounts" and Chapter X "The Procedure of Forming Royal Writs" (Shamasastry, 1915)

## An Honest Note on This Mapping

Unlike `auditor.md` or `intelligence.md`, this role has no single dedicated Kautilyan office to point to — there is no chapter titled "The Archivist." This file is the weakest direct mapping of the seven, and it's worth saying so plainly rather than implying a textual authority that isn't there. What it draws on instead: Chapter VII's insistence that accounts be kept accurately and continuously (not reconstructed from memory after the fact), and Chapter X's formal procedure for how royal writs — official documents — were composed, reviewed, and issued, which implies a standing discipline of record-keeping surrounding the king's decisions.

## The Role, Applied to Citiviser

1. **Living documentation, not point-in-time deliverables.** `docs/README.md` states this directly: "all three living documents (PRD/TRD/DESIGN) should be updated in the same pull request as any change they describe — an outdated requirements doc is worse than no doc at all." This is Chapter VII's "accounts kept continuously" principle applied to product and technical documentation instead of revenue.
2. **A formal procedure for what counts as a decision worth recording**, mirroring Chapter X's writ procedure. Not every code change needs an ADR; a change to how the system is *shaped* — the kind of thing `docs/DESIGN.md` §9 records — does. The four ADRs already written (lead-based funnel, manual UTR confirmation, Phone OTP verification, SEO/schema integrity) are the model for what future decisions of that weight should look like.
3. **Honest record-keeping, including of failure.** `docs/TRD.md` §11 ("Known Regressions & Lessons") is deliberately not scrubbed — it documents three real mistakes with the reasoning for why they happened. This is a direct extension of the Archivist's charter: the record exists to be useful to whoever reads it next, not to make past work look cleaner than it was.

## What Would Violate This Role

Letting a document go stale the way `docs/DEPLOYMENT.md` already has (it still describes a `middleware.ts` file and a `next.config.ts` that no longer match the live repository — noted honestly in `docs/README.md` rather than silently left wrong); recording only successes and treating documented mistakes as something to hide rather than the most instructive part of the record; writing a document once and treating it as permanently finished.
