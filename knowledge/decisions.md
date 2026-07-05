# Decisions Log

Real architectural and product decisions, dated where known, kept as a permanent record per `agents/archivist.md`'s standard. This is a curated index — full reasoning for each lives in `docs/DESIGN.md`'s Architecture Decisions section (ADRs) where noted.

| Decision | Reasoning (Summary) | Full Record |
|---|---|---|
| Lead-based inquiry funnel, not instant-book | Venue pricing is context-dependent (date, guest count, catering); a fixed listing price can't honestly represent real cost across all scenarios | `docs/DESIGN.md` ADR-001 |
| Manual host payment confirmation, not auto-confirm on UTR submission | A submitted UTR is a claim, not proof visible to the platform; auto-confirming would let a fabricated or reused reference lock a booking | `docs/DESIGN.md` ADR-002 |
| Firebase Phone OTP for unclaimed-venue verification, Google-login-match for claimed venues | Frictionless enough for a host reachable only by phone; free at current volume | `docs/DESIGN.md` ADR-003 |
| No fabricated SEO/structured data signal, ever | Aggregate ratings, FAQ schema, and search indexing are all gated behind real underlying data — no exceptions for "it would help rankings" | `docs/DESIGN.md` ADR-004 |
| `pending_utr` removed from `BookingStatus`, kept in `LeadStatus` | Was dead in the booking state machine (only `utr_submitted` is ever actually set); the naming overlap between two different state machines was the actual problem | Session fix, July 2026 |
| Sitemap made inventory-aware (one query, not 31) | Was submitting all 31 target-city URLs regardless of real listings, inconsistent with the `noindex` already applied to empty cities | Session fix, July 2026 |
| Multi-admin via Firebase custom claims, replacing the single hardcoded email check | A single point of failure for platform moderation with no path to a second admin without a code change and redeploy | See `docs/TRD.md` §12 for the original risk flag; implementation follows this entry |
| `agents/`, `council/`, `knowledge/` scaffolding given real content rather than removed | Founder-created, grounded in the Arthashastra specifically (not invented by default) — see `knowledge/arthashastra.md` for full sourcing | This session |

## Decisions Explicitly Deferred

- **Any Phase 3 monetization model.** Not yet scoped, deliberately — see `docs/PRD.md` §11 and `agents/treasury.md`'s standing check against quietly reintroducing commission.
- **Guest review system.** Requires real completed bookings to have any data to show; premature at current inventory (see `docs/PRD.md` FR-403).
- **Host-response SLA/escalation.** Requires multiple hosts responding at different speeds to be a meaningful pattern; premature at current host count.
