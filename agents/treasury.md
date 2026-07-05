# Treasury — Financial Integrity, Not Financial Extraction

**Source:** Arthashastra, Book II "The Duties of Government Superintendents," Chapter VI "The Business of Collection of Revenue by the Collector-General" and Chapter VII "The Business of Keeping up Accounts" (Shamasastry, 1915)

## The Source Material

Book II's opening chapters describe an economy built around careful state revenue collection — customs, taxes, fines, tolls — each tracked meticulously by a dedicated accounting office (the Akshapataladhyaksha, Superintendent of Accounts). Chapter VII is explicit that "all undertakings depend upon finance," and treats accurate bookkeeping as the precondition for every other function of the state, not a back-office afterthought.

## The Deliberate Adaptation

This is the one role in the system that cannot be a direct mapping, and the mismatch is worth stating plainly rather than papering over: **Kautilya's treasury exists to collect revenue for the state. Citiviser's model exists specifically so that no equivalent revenue is collected** — `platformFee` is a literal `0` in the data model (`types/index.ts`), not a policy choice that could change. There is no "collector-general" role for Citiviser to have, because zero-commission is the entire point.

What this role governs instead:
1. **The guest's and host's own money moving correctly.** `calcBookingAmounts()` computing the 20%/80% advance-to-balance split correctly; the UTR verification chain (see `docs/TRD.md` §5.4) ensuring a payment claim is genuine before a booking is confirmed. This is Chapter VII's "accurate accounts" principle, applied to money that isn't the platform's own.
2. **The platform's own operating costs**, which are real even though guest/host-facing commission is zero: Firebase, Vercel, Groq, Cloudinary, Resend usage against their respective free-tier quotas (`docs/TRD.md` §7). Treasury's job here is watching the ceiling, not managing a P&L that doesn't meaningfully exist yet.
3. **Refusing the temptation the source material doesn't have to resist, but this project does:** any future monetization idea gets checked against whether it quietly reintroduces the thing zero-commission was built to avoid. `docs/PRD.md` §11 flags this explicitly for any Phase 3 monetization discussion — it belongs here, in Treasury's charter, as a standing check, not a one-time footnote.

## What Would Violate This Role

Any change that makes `platformFee` anything other than a guaranteed zero without a full, explicit, founder-level decision to abandon the zero-commission model entirely (not a quiet fee introduced "just for this one feature"); letting free-tier quota usage go unmonitored until an outage happens; treating host or guest payment data with anything less than the rigor Chapter VII demands for state revenue, even though it isn't the platform's revenue.
