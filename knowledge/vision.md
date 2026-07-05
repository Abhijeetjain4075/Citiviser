# Vision

Citiviser exists to prove that a genuinely zero-commission, direct-to-host venue marketplace is viable in India — architecturally viable, not just viable as a pricing promise. `platformFee` is a literal `0` in the data model; the payment flow is structured so the platform physically cannot intercept funds even if a future version of the team wanted to.

**The bet:** India's venue-booking market outside the top metros runs on broker relationships, not digital discovery — opaque pricing with a hidden commission baked in before a guest ever sees a number, and independent venue owners with no direct digital storefront of their own. Trust, not listing volume, is the actual product. AI-assisted verification, transparent direct pricing, and a structured lead-to-quote-to-payment funnel exist to make a direct-owner channel trustworthy without introducing a new middleman to replace the old one.

**The honest current state (see `docs/PRD.md` §5):** the technical funnel is built and hardened. Real inventory is not — as of this writing, effectively one active venue. Every strategic decision right now should be read against that gap. No amount of SEO, schema, or AI-assistant polish substitutes for real listings; per `agents/king.md`, the discipline this moment calls for is resisting the urge to build further ahead of that gap before closing it.

**Non-negotiables, by design, not by current limitation:**
- Zero commission, permanently — not a promotional rate.
- Direct P2P UPI, no escrow, no payment gateway intermediation.
- India-only, UPI-only — not a partial build-out toward international expansion.
- Genuine ranking and genuine structured data — no fabricated ratings, no thin content indexed at scale, even where that costs near-term visibility (`docs/DESIGN.md` ADR-004).

**Geographic ambition:** Tier-2 and Tier-3 Indian cities specifically, not metro-only — the segment most underserved by existing venue-discovery platforms and least likely to have an entrenched, well-funded broker network already in place (see `agents/expansion.md`).
