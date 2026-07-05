# Decisions Log

Architecture-level decisions are recorded formally as ADRs in `docs/DESIGN.md` §9 — this file indexes them plus decisions made at the strategy/process level that don't rise to a full ADR but are worth a permanent record (per `agents/archivist.md`).

## Architectural (full ADRs in docs/DESIGN.md §9)
- **ADR-001:** Lead-based inquiry funnel over instant-book — venue pricing is context-dependent; a fixed listed price can't honestly represent it.
- **ADR-002:** Manual host payment confirmation over auto-confirm on UTR submission — a submitted UTR is a claim, not proof; only the host's own bank view is genuine verification.
- **ADR-003:** Firebase Phone OTP for unclaimed-venue host verification — frictionless, free, doesn't require a pre-existing account for exactly the hosts most worth onboarding.
- **ADR-004:** Structured data and SEO content must reflect real platform state — no fabricated ratings, no indexed thin content, even at the cost of near-term page count.

## Strategic / Process
- **Zero-commission is treated as an architectural constraint, not a pricing decision** — meaning any future monetization proposal must be evaluated against whether it structurally reintroduces a commission, not just whether it's separately labeled a "fee." See `agents/treasury.md`.
- **Host acquisition, not conversion optimization, is the current priority metric** — explicit in `docs/PRD.md` §5: defer funnel-tuning work until inventory exists in double digits per city.
- **Depth over breadth in city expansion** — 2–3 anchor cities before pursuing all 31 target cities simultaneously (`docs/PRD.md` §11), reasoned through the Mandala/Shadgunya framework in `agents/expansion.md`.
- **Documentation is a living artifact, updated in the same change as whatever it describes** — not a one-time deliverable. See `agents/archivist.md`.
- **Regressions are recorded, not scrubbed** — `docs/TRD.md` §11 keeps three real historical mistakes on record because the failure pattern is instructive for future work on this codebase.

## Open / Not Yet Decided
- Phase 3 monetization model, if any, beyond the zero-commission core — explicitly unscoped in `docs/PRD.md` §11 pending real usage data.
- Whether/how to formally staff the `agents/*.md` roles beyond the founder as a single-person operation — see `agents/king.md` on final authority remaining with the founder regardless of future delegation.
