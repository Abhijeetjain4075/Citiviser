# Customers

Synthesized personas from `docs/PRD.md` §3 — these represent the target user shape, not verified data from real, named customers (which don't yet exist in meaningful volume; see `knowledge/vision.md` on current inventory state).

## Guest — "Priya, 29, planning a wedding function in Jaipur"
- Discovers venues through search, not personal network or broker referral.
- Price-sensitive in a specific way: not looking for the cheapest option, looking for the *real* number — distrustful of an opening broker quote that's assumed to have margin baked in.
- UPI is a default payment method, not a novel one — near-universal comfort with it in the target demographic.
- The binding constraint on conversion is trust, not price: needs confidence the venue matches its listing before paying any advance.

## Host — "Rakesh, owns a banquet hall in Indore"
- Currently either broker-dependent (10–20% commission erosion, felt as a real cost) or running purely on word-of-mouth with no digital booking infrastructure at all.
- Not assumed to be technical. Onboarding must work from a phone number and OTP, not require comfort with a dashboard or a laptop-first workflow (`agents/builder.md`'s population-threshold logic applies here too: don't build onboarding friction the actual host base can't clear).
- The value proposition is inbound demand, not a listing — a directory entry with no leads is worthless to this persona regardless of how well-designed it is.
- Needs to trust that a guest's "advance payment" claim is real before treating a lead as a serious booking — this is exactly what the manual UTR-confirmation flow (ADR-002) is built to protect.

## Platform Admin — currently the founder, singularly
- Moderates listings for authenticity pre-publish.
- Single point of failure by current design (`docs/TRD.md` §12) — no second admin account exists without a code change.

## What's Explicitly Not Yet Known
Real conversion behavior, real host response-time patterns, real review sentiment — none of this exists in usable volume yet. Per `agents/intelligence.md`, don't substitute assumption for data here once real usage exists; update this file when it does.
