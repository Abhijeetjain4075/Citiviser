# Citiviser — Product Requirements Document (PRD)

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
| **Status** | Living document — v1.0 |
| **Owner** | Abhijeet Jain (Founder) |
| **Last Updated** | July 2026 |
| **Scope** | Full platform — booking marketplace, host onboarding, AI assistant, SEO/growth engine |

> This PRD records historical requirements and design rationale. It is not evidence that any capability is currently available in production. Treat feature/status labels and metrics as historical unless revalidated against executable code and the live deployment.

---

## 1. Executive Summary

Citiviser is a platform for discovering event venues and stays and requesting quotes from published hosts in India — including banquet halls, farmhouses, resorts, homestays and conference rooms — built on a **zero-commission, direct-to-host UPI payment model**. Listings and availability are host-supplied. AI may assist discovery and listing copy, but it does not independently verify property ownership, host identity, physical condition, payment receipt, or fraud risk. Citiviser does not process or hold funds.

The core bet is to make event-venue and stay discovery more transparent through published listings, direct host communication, structured quotes, and clearly disclosed booking/payment states. AI-assisted copy or discovery is not a substitute for verifying a property, a host's identity, current availability, or a bank transfer.

## 2. Problem Statement

**For guests:** Booking a banquet hall, farmhouse, or wedding venue in a Tier-2/3 Indian city today typically means calling a broker, negotiating an opaque price with a hidden commission baked in, and having no reliable way to verify the venue matches what was described before paying an advance.

**For hosts (venue owners):** Independent venue owners — the majority of India's actual event-space supply — have no direct digital storefront. They rely on brokers who take 10–20% commissions, or informal WhatsApp/Instagram presence with no booking infrastructure, payment collection, or lead management.

**The gap Citiviser targets:** a zero-commission, direct-to-host channel with structured quotes and clear payment/booking states—without implying independent property verification, payment security, or escrow.

## 3. Target Users & Personas

### Persona 1 — The Guest ("Priya, 29, planning a wedding function in Jaipur")
- Discovering venues via search, not personal network
- Price-sensitive; wants to know the *real* number, not a broker's opening offer
- Comfortable with UPI as a primary payment method (near-universal in India)
- Needs confidence the venue is real and matches photos before paying an advance

### Persona 2 — The Host ("Rakesh, owns a banquet hall in Indore")
- Currently reliant on brokers or word-of-mouth; commission erosion is a real, felt cost
- Not necessarily technical — onboarding must work over a phone, not assume a laptop or deep digital literacy
- Wants leads, not just a listing — the value is inbound demand, not a directory entry
- Needs to trust that a guest paying an "advance" is real, not a scam inquiry

### Persona 3 — Platform Admin (Founder / small internal team)
- Moderates listings for authenticity before they go live
- Needs visibility into the funnel (leads → quotes → bookings) to spot drop-off
- Currently a single hardcoded admin account — **not yet a multi-admin system**

## 4. Core Value Proposition

| Differentiator | As-Built Reality |
|---|---|
| **Zero commission** | `platformFee` is a literal `0` in the data model on every booking — not a marketing claim, a type-level guarantee. |
| **Direct UPI, no escrow** | Guests pay each host's own UPI VPA directly. Citiviser never intermediates funds. |
| **AI-assisted discovery and content enrichment** | AI may assist search interpretation and listing/article copy. It does not independently verify a property, host identity, physical condition, availability, or payment. |
| **AI concierge ("Civi")** | A chat assistant with live tool-calling against real venue/booking data — not a static FAQ bot. |
| **Tier-2/3 city focus** | 31 target cities beyond the usual metro-only coverage, with dedicated city landing pages. |
| **WhatsApp-native instinct** | Host-facing flows are designed assuming a phone number and OTP verification, not a required desktop account. |

## 5. Success Metrics

**Live inventory snapshot — 2026-10-29:** the production `/api/venues` endpoint returned an empty list. The database contained 89 non-deleted rows marked published with `owner_uid IS NULL`; these ownerless legacy rows do not qualify as public/bookable inventory and must not be represented as currently available listings. Re-check this snapshot after the claim → moderation → publication flow is validated.

| Metric | Why it matters | Current State |
|---|---|---|
| Public, bookable venues (published, claimed, non-deleted) | The actual product — no public inventory, no booking funnel | 0 in the 2026-10-29 production snapshot |
| Cities with ≥1 public, bookable listing | Determines which city routes have actual inventory behind them | 0 of 31 in the 2026-10-29 snapshot |
| Lead → Quote conversion rate | Measures host responsiveness — the funnel's first real trust test | Not yet measurable at current volume |
| Quote → UTR submission rate | Measures guest confidence in the quoted price / venue | Not yet measurable |
| UTR → Host-confirmed rate | Measures how often a submitted payment reference is independently matched to a host bank receipt | Not yet measurable |
| Time-to-first-response (host) | A slow host response kills conversion; this is the funnel's weakest link today (no SLA, no escalation) | Not tracked — **gap** |

**Recommendation:** until inventory exists in double digits per city, defer conversion-rate optimization work entirely and treat **host acquisition** as the only metric that matters.

## 6. Competitive Landscape

India's venue-discovery space includes broker-heavy aggregators (WeddingZ, BookEventz-style platforms) and generalist local-services marketplaces that list venues as one category among many. The common pattern across most competitors: commission-based host monetization, which structurally means the host's price to the guest already has a broker's margin baked in before Citiviser-style "zero commission" even enters the conversation.

Citiviser's positioning is not "more listings than X" — a losing game against funded competitors — but **"the only real zero-commission option,"** which is a claim rivals structurally cannot make without changing their own revenue model. This should be treated as the core go-to-market wedge, not one differentiator among many.

*(This section should be refreshed periodically with current competitor pricing/positioning — it is directional, not a formal market research report.)*

## 7. Functional Requirements

Numbered by area, prioritized MoSCoW-style (Must/Should/Could/Won't). ✅ = built and verified live. 🔧 = built but has known issues (see TRD §13 for detail). 📋 = planned, not built.

### 7.1 Discovery & Browse
- **FR-101 [Must] ✅** Guests can browse active venues filtered by city and category via query parameters (`/venues?city=X&category=Y`).
- **FR-102 [Must] ✅** Dedicated city landing pages (`/[city]`) for the 31 target cities, showing real inventory where it exists and an honest "coming soon" state where it doesn't.
- **FR-103 [Should] ✅** AI-assisted search (`/api/agent-search`) that interprets natural-language queries against live venue data.

### 7.2 Inquiry-to-Booking Funnel
- **FR-201 [Must] ✅** Guest submits an inquiry (event date, guest count, event type, requirements) against a specific venue, creating a `lead`.
- **FR-202 [Must] ✅** Host receives a notification and reviews guest requirements via a dedicated quote gateway.
- **FR-203 [Must] ✅** Host submits a price quote; guest is notified and can proceed to payment.
- **FR-204 [Must] ✅** Guest pays a 20% advance via UPI directly to the host's own VPA, then submits their 12-character transaction UTR for verification.
- **FR-205 [Must] ✅** Host manually confirms the UTR/payment was received before the booking is marked confirmed — **not** auto-confirmed on UTR submission alone (a deliberate trust decision, see Design Doc ADR-003).
- **FR-206 [Should] ✅** Double-booking prevention: a venue cannot receive two confirmed/pending bookings for the same date.
- **FR-207 [Should] ✅** Leads expire automatically (server-enforced) if not converted within a time window.

### 7.3 Host Onboarding
- **FR-301 [Must] ✅** Hosts can list a venue via `/host` — the actual, public onboarding entry point (not the admin panel).
- **FR-302 [Must] ✅** For an *unclaimed* venue (one Citiviser has pre-seeded but no owner has verified), a prospective host verifies via free Firebase Phone Auth (OTP) rather than requiring a pre-existing account — designed to be frictionless for a host who may be reached only by WhatsApp/SMS.
- **FR-303 [Must] ✅** For an *already-claimed* venue, only the verified owner (matched by UID) can submit updates.
- **FR-304 [Should] ✅** Hosts upload KYC-adjacent documents (utility bill / lease) and cover photos, stored in owner-scoped paths.

### 7.4 Trust & Verification
- **FR-401 [Must] ✅** New venue listings and blog submissions pass through AI verification before going live.
- **FR-402 [Must] ✅** Structured data (schema.org) marks listings as verified businesses — but never fabricates ratings or reviews; these only appear when real data exists.
- **FR-403 [Should] 📋** Guest-side post-stay reviews feeding back into venue ratings. **Not yet built** — `reviewCount`/`ratingValue` fields exist in the schema but there is no user-facing review submission flow yet.

### 7.5 AI Assistant ("Civi")
- **FR-501 [Should] ✅** Chat assistant with live tool-calling: venue search, availability check, price estimate, booking help, price negotiation.
- **FR-502 [Must] ✅** Civi accurately represents the zero-commission model and does not misrepresent itself as human when sincerely asked.

### 7.6 Admin
- **FR-601 [Must] ✅** A single admin account can moderate leads and view error logs.
- **FR-602 [Could] 📋** Multi-admin support with role-based access (custom claims) rather than one hardcoded email. Currently a single point of failure for platform moderation.

## 8. Non-Functional Requirements

- **Security:** All guest PII (phone, event details) must be gated behind authentication before display — not accessible via a guessable URL alone. *(This was a real gap found and fixed during platform hardening; see TRD §7.)*
- **Zero operating cost floor:** The platform must remain operable entirely on free tiers (Vercel, Firebase Spark, Groq free tier) until real revenue or funding exists. This is a hard constraint, not a preference — it shapes nearly every technical decision (see Design Doc §2).
- **Mobile-first operations:** The founder currently operates without laptop access (Android + Termux only). Any process requiring a GUI-only tool, a desktop-only IDE, or a workflow that can't be driven from a terminal is **not viable** as an operational dependency.
- **Regulatory:** Guest and host PII handling should anticipate India's DPDP Act obligations even pre-scale — this is not yet a compliance program, but data minimization and purpose limitation should be defaults, not afterthoughts.

## 9. Out of Scope (Explicitly)

- **In-app payment processing / escrow.** Direct P2P UPI is the model by design — not a stopgap until a "real" payment gateway is added.
- **In-app chat between guest and host.** The lead → quote → UTR funnel is the entire communication surface; there is no messaging thread.
- **International expansion.** India-only, UPI-only, by design — this is not a partial build-out, it's the actual market fit.

## 10. Key Risks & Assumptions

| Risk | Severity | Notes |
|---|---|---|
| **Inventory cold start** | Critical | The single biggest lever on every other metric. No SEO, schema, or AI-assistant work substitutes for real listings. |
| **Free-tier scaling ceilings** | Medium | Firestore Spark tier, Vercel free tier, and Groq free tier all have quotas. Not a problem at current scale; will need a deliberate migration plan before it is. |
| **Single-admin bottleneck** | Medium | All moderation currently depends on one person with one hardcoded account. |
| **Host response latency** | Medium | No SLA or escalation exists if a host doesn't respond to a lead — a slow response likely kills a meaningful fraction of otherwise-convertible inquiries. |
| ~~No automated test suite~~ | — | **Resolved** — Vitest suite covers `isValidUTR`, `calcBookingAmounts`, `submitUTR`, and `confirmBooking` (`npm test`). See `docs/TRD.md` §9 for remaining coverage gaps (`cancelBooking` next). |

## 11. Release Phasing

- **Phase 0 (current):** Funnel correctness and security hardening — substantially complete as of this document.
- **Phase 1:** Host acquisition in 2–3 anchor cities (depth over breadth) before pursuing all 31 target cities simultaneously.
- **Phase 2:** Host-response SLA + escalation, guest review system, multi-admin moderation.
- **Phase 3 [not yet scoped]:** Any monetization beyond the zero-commission core (e.g., optional paid promotion for hosts) — would need to be evaluated against the "zero commission" brand promise carefully, since it is the platform's primary differentiator.

## 12. Glossary

| Term | Meaning |
|---|---|
| **Lead** | A guest inquiry against a specific venue, before a price is agreed. |
| **Quote** | A host's price response to a lead. |
| **UTR** | UPI Transaction Reference — the 12-character alphanumeric ID a guest submits as payment proof. |
| **pending_utr** | Lead/booking state after a UTR is submitted but before the host has manually confirmed receipt. |
| **Unclaimed venue** | A pre-seeded listing with no verified owner yet — the target of host-acquisition outreach. |
