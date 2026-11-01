# Citiviser — System & Architecture Design Document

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
| **Structure** | Adapted from [arc42](https://arc42.org) (12-section open-source architecture template), scaled to a solo-founder project — sections are kept even when brief, none are padded |
| **Companion to** | [PRD.md](./PRD.md) (what/why), [TRD.md](./TRD.md) (detailed specs) |
| **Last Updated** | July 2026 |

---

## 1. Introduction and Goals

Citiviser exists to prove that a genuinely zero-commission, direct-to-host venue marketplace is technically and operationally viable in India — not just as a pricing gimmick, but as an architecture where the platform *cannot* take a cut even if it wanted to (payments never route through it).

**Top architectural quality goals, in priority order:**
1. **Trust integrity** — the verification and payment-confirmation chain must be genuinely hard to forge, not just hard to notice being forged.
2. **Zero operating cost** — every architectural choice must survive on free infrastructure tiers indefinitely, since there is no funding runway underwriting paid infra.
3. **Operable from a phone** — the founder builds and ships from Android/Termux with no laptop. Any workflow assuming a GUI-only tool is a workflow that cannot be executed.
4. **Genuine discoverability** — SEO and AI-assistant surfaces must reflect real platform state, never fabricated signals (see Design Decision ADR-004).

## 2. Constraints

| Constraint | Type | Impact |
|---|---|---|
| No laptop; Android + Termux only | Technical/Organizational | Rules out any tool requiring a desktop IDE, Firebase CLI installed locally, or GUI-only deployment steps. Firebase rules deployment specifically had to be re-architected around this (see §7, Deployment View). |
| Solo founder, no dedicated engineering team | Organizational | No code review process beyond self-audit; documentation (this file included) substitutes for tribal knowledge a team would otherwise carry. |
| Must remain on free infrastructure tiers | Technical/Business | Firebase Spark, Vercel free tier, Groq free tier — all have quotas that are non-issues today but are a real ceiling to plan around before any traffic-driving growth push. |
| India-only, UPI-only payment model | Business | Rules out any payment gateway integration as a "future enhancement" — the architecture assumes direct P2P transfer with off-platform settlement, permanently. |

## 3. Context and Scope

```mermaid
graph TB
    Guest[Guest]
    Host[Venue Host]
    Admin[Platform Admin]

    subgraph Citiviser["Citiviser Platform"]
        App[Next.js Application]
    end

    Firebase[(Firebase<br/>Firestore / Auth / Storage)]
    Groq[Groq AI<br/>Llama 3.3 70B]
    Cloudinary[Cloudinary<br/>Image Hosting]
    Resend[Resend<br/>Email]
    UPI[UPI Apps<br/>external, not integrated]

    Guest -->|browse, inquire, pay advance| App
    Host -->|list venue, quote, confirm payment| App
    Admin -->|moderate| App

    App <--> Firebase
    App <--> Groq
    App -->|signed upload| Cloudinary
    App -->|contact form| Resend

    Guest -.->|pays directly, off-platform| UPI
    UPI -.->|funds land directly, no platform involvement| Host

    style UPI fill:#f9f9f9,stroke:#999,stroke-dasharray: 5 5
```

The critical detail this diagram is designed to make visible: **the UPI payment flow is dashed because it genuinely does not pass through the Citiviser system.** The platform only ever sees a UTR *reference string* submitted after the fact — it has no technical ability to intercept, hold, or redirect the money itself. This is the architectural expression of "zero commission," not just a policy statement.

## 4. Solution Strategy

| Decision | Why |
|---|---|
| Next.js App Router + Server Actions over a separate REST/GraphQL API | Solo-founder velocity — one deployable, one language, no API-versioning overhead for an internal-only mutation surface. |
| Firestore over a relational database | Matches the actual access patterns (owner-scoped documents, simple filters) without needing a hosted SQL instance; free-tier-friendly; security rules provide row-level access control without an application-layer permission system. |
| Lead-based inquiry funnel, not instant-book | A venue's real price is negotiable and context-dependent (guest count, date, catering) in a way a fixed listing price can't capture honestly — instant-book would force either overpricing or a bait-and-switch quote, undermining the trust goal directly. |
| Manual host payment confirmation, not auto-confirm on UTR submission | A submitted UTR is a *claim*, not proof — auto-confirming on submission alone would let a guest claim a booking with a fabricated or reused reference. Requiring the host to check their own bank account keeps the actual verification authority with the party who can see the real transaction. |

## 5. Building Block View

```mermaid
graph TD
    subgraph "app/ — Routes & Pages"
        Venues["venues/, [city]/<br/>Discovery"]
        Inquire["inquire/, track/<br/>Lead capture & status"]
        HostQuote["host/quote/[leadId]<br/>Quote gateway"]
        Booking["booking/[venueId]<br/>Payment submission"]
        HostDash["host/*<br/>Listings & bookings mgmt"]
        AdminPanel["admin/*<br/>Moderation"]
    end

    subgraph "app/actions/ — Server Mutations"
        BookingActions["booking.ts<br/>submitUTR, confirmBooking,<br/>cancelBooking, notifyHostOfNewLead"]
        VenueActions["venue.ts<br/>createVenue"]
        BlogActions["blog.ts<br/>submitBlog + AI verify"]
    end

    subgraph "lib/ — Core Logic"
        FirebaseLib["firebase.ts / firebaseAdmin.ts<br/>Client + Admin SDK init"]
        RankEngine["rankEngine.ts<br/>SEO schema + sitemap generation"]
        Groq["groq.ts<br/>AI tool-calling + verification"]
        Notifications["notifications.ts<br/>Dispatch + mark-read"]
        Utils["utils.ts<br/>UTR validation, amount calc"]
    end

    subgraph "types/"
        Types["index.ts<br/>Shared Venue/Lead/Booking types"]
    end

    Venues --> FirebaseLib
    Inquire --> BookingActions
    HostQuote --> BookingActions
    Booking --> BookingActions
    HostDash --> BookingActions
    AdminPanel --> FirebaseLib

    BookingActions --> FirebaseLib
    BookingActions --> Notifications
    VenueActions --> FirebaseLib
    BlogActions --> Groq

    BookingActions --> Types
    VenueActions --> Types
    FirebaseLib --> Types
```

## 6. Runtime View — The Booking Lifecycle

The single most important flow in the system, shown end-to-end:

```mermaid
sequenceDiagram
    actor Guest
    participant Widget as Inquiry Widget
    participant Firestore
    participant Host
    participant QuoteGateway as Host Quote Gateway
    participant BookingPage as Booking Page
    participant Actions as Server Actions

    Guest->>Widget: Submit inquiry (date, guests, event type)
    Widget->>Firestore: signInAnonymously() + setDoc(leads/{id})
    Widget->>Actions: notifyHostOfNewLead()
    Actions-->>Host: Notification dispatched
    Widget-->>Guest: Redirect to /track/{leadId}

    Host->>QuoteGateway: Open magic link
    QuoteGateway->>QuoteGateway: Verify (Google UID match, or Phone OTP if unclaimed)
    Host->>QuoteGateway: Submit quote amount
    QuoteGateway->>Firestore: updateDoc(lead: status=quoted)

    Guest->>Firestore: onSnapshot sees quote (real-time)
    Guest->>BookingPage: Navigate to /booking/{venueId}?leadId={id}
    Note over Guest: Pays advance directly via UPI app<br/>(off-platform, not shown — see Context diagram)
    Guest->>BookingPage: Submit 12-char UTR
    BookingPage->>Actions: submitUTR()
    activate Actions
    Actions->>Actions: Validate lead ownership + expiry
    Actions->>Actions: Check double-booking conflict
    Actions->>Actions: Check UTR not in ledger (replay prevention)
    Actions->>Firestore: Create booking (status=utr_submitted)<br/>Update lead (status=pending_utr)<br/>Lock UTR in ledger
    deactivate Actions
    Actions-->>Host: Notify: "payment received, please verify"
    Actions-->>Guest: Notify: "UTR submitted, awaiting host"

    Host->>Host: Checks own bank account
    Host->>Actions: confirmBooking()
    activate Actions
    Actions->>Actions: Verify ownerUid match + status=utr_submitted
    Actions->>Firestore: Update booking (status=confirmed)<br/>Update lead (status=accepted)
    deactivate Actions
    Actions-->>Guest: Notify: "Booking confirmed!"
```

## 7. Deployment View

```mermaid
graph LR
    Dev[Founder<br/>Android + Termux] -->|git push| GitHub[GitHub main branch]
    GitHub -->|auto-deploy| Vercel[Vercel<br/>App + Server Actions]
    GitHub -->|triggered on rules/index changes only| Actions[GitHub Actions]
    Actions -->|firebase deploy| FirebaseProject[Firebase Project<br/>Rules / Indexes / Storage Rules]
    Vercel <--> FirebaseProject
```

**The deployment split in the diagram above is deliberate and easy to miss:** application code and Firebase security configuration are two *separate* deployment targets. A green Vercel deployment says nothing about whether current `firestore.rules` are actually live — that depends entirely on the GitHub Actions workflow having a successful run. This was, in practice, the source of a real incident: rules changes sat un-deployed for a period because the workflow was added after the rules had already changed, and nothing re-triggered it. **Operational rule: after any change to `firestore.rules`, `firestore.indexes.json`, or `storage.rules`, check the Actions tab — do not infer deployment status from Vercel alone.**

## 8. Crosscutting Concepts

- **Authentication surface:** always an in-page modal (`LoginModal`), never a dedicated route. Any new authenticated feature should follow this pattern rather than assume a `/login` page exists.
- **Session security:** Firebase ID tokens are exchanged for an HttpOnly cookie via a dedicated API route — never set directly via client-side `document.cookie`.
- **Rate limiting:** every publicly reachable AI/compute endpoint gets an in-memory, per-IP limiter. This is a pattern to repeat for any new open endpoint, not a one-off fix.
- **Non-blocking notifications:** notification dispatch failures never block the guest/host-facing action that triggered them (`try/catch` around every `dispatchNotification` call) — a slow or failed notification should never be the reason a booking fails to save.
- **Owner-scoped storage paths:** any new file-upload feature should follow `{resource}/{ownerUid}/{...}`, never a bare resource ID, to keep Storage rules enforceable.

## 9. Architecture Decisions

### ADR-001: Lead-Based Inquiry Funnel Over Instant-Book

**Status:** Accepted
**Context:** Venue pricing in India's event space is highly context-dependent (date, guest count, catering needs, seasonality) — a single listed price cannot honestly represent the real cost across all scenarios.

**Decision:** Guests submit requirements as a `lead`; hosts respond with a specific `quote`; only after a quote exists can payment proceed.

**Options Considered:**

| Dimension | Instant-Book (fixed price) | Lead → Quote (chosen) |
|---|---|---|
| Guest friction | Lower (no waiting for a host) | Higher (host response required) |
| Pricing honesty | Risk of bait-and-switch at payment time | Price is confirmed before any money moves |
| Host control | None — price is fixed in the listing | Full — host prices each inquiry |

**Consequences:** Conversion depends heavily on host responsiveness, which is currently untracked (see TRD §13, PRD §10 risk). This is the direct cost of the trust benefit and should be monitored once volume justifies it.

### ADR-002: Manual Host Payment Confirmation Over Auto-Confirm

**Status:** Accepted
**Context:** A UTR submitted by a guest is a *claim* of payment, not cryptographic proof visible to the platform. Auto-confirming a booking the moment a UTR is submitted would let a guest lock a booking using a fabricated or previously-used reference number, before any real verification occurs.

**Decision:** A submitted UTR moves a booking to `utr_submitted`; only the host — who can see the actual transaction in their own bank/UPI app — can transition it to `confirmed`.

**Trade-off:** This introduces a manual step and a dependency on host attentiveness, which is slower than an automated flow. It was chosen anyway because the alternative failure mode (a false "confirmed" booking) is worse for trust than a delay.

### ADR-003: Firebase Phone OTP for Unclaimed-Venue Host Verification

**Status:** Accepted
**Context:** An *unclaimed* venue (pre-seeded by Citiviser, not yet claimed by a real owner) needs some verification step before letting whoever holds the magic link set a payout UPI ID — but requiring a full pre-existing account would add friction for exactly the hosts the platform most needs to onboard.

**Decision:** Phone-based OTP (Firebase Phone Auth, free tier) as the verification factor for unclaimed venues; Google-login-with-UID-match for already-claimed venues.

**Consequences:** Zero cost at current volume (Spark tier includes a meaningful free SMS allowance). Will need cost monitoring if host-acquisition volume scales meaningfully, since Phone Auth SMS costs apply beyond the free tier.

### ADR-004: Structured Data and SEO Content Must Reflect Real Platform State

**Status:** Accepted
**Context:** Programmatic SEO (city-by-category page generation, schema.org markup) can easily drift into displaying more inventory or credibility signal than actually exists — a well-known search-engine-policy risk ("thin content at scale," fabricated structured data).

**Decision:** Every SEO-facing signal is conditionally rendered on real data: `aggregateRating` schema only appears with a genuine rating and review count; `FAQPage` schema and search-engine indexing (`noindex`) are gated behind a city actually having real venue inventory, not just being on the target-city list.

**Consequences:** Fewer pages are indexable today than a "maximize page count" approach would produce. This is intentional — the trade favors durable, policy-compliant ranking over near-term page count, consistent with quality goal #1 (trust integrity) applying to the platform's relationship with search engines, not just with guests and hosts.

### ADR-005: The Arthashastra Operating Framework Is a Documentation System, Not Autonomous Software

**Status:** Accepted
**Context:** `agents/`, `council/`, and `knowledge/` existed as named-but-empty scaffolding, risking a future contributor (human or AI) assuming a working multi-agent system existed where there was none — the same "signal that isn't backed by anything real" failure mode ADR-004 addresses for search engines, applied internally.

**Decision:** Each of the seven `agents/*.md` files is a decision-making charter — a structured, textually-grounded way to reason about one domain (founder discipline, market intelligence, financial integrity, fraud prevention, infrastructure, expansion strategy, documentation) — not a role for autonomous code to fill. `knowledge/*.md` holds synthesized, honestly-sourced strategic context; `council/*.log` is a real activity record, appended to only for genuine sessions.

**Consequences:** This framework provides no automation on its own. If an actual autonomous multi-agent system is ever built on top of it, that would warrant its own ADR and its own architecture section — this decision explicitly scopes the current system as documentation-and-reasoning-only, to prevent scope creep into implying capability that doesn't exist.


### ADR-006: Evidence-Gated Legacy Listing Claims and Parent-First Locking

**Status:** Proposed in draft PR #53 (1 November 2026); pending exact-head CI, review, merge and deployment verification.

**Context:** Legacy venue rows may be ownerless and must remain hidden from guest search. A direct claim action that assigns `owner_uid` at submission time creates an ownership-fraud path. A separate authenticated discovery route is needed, but it must not expose host contact or payout data. Concurrent guest inquiries or UTR submissions must also be serialized against claim approval.

**Decision:**
- Keep public guest endpoints closed to ownerless inventory.
- Provide verified-email-only, per-account/per-IP rate-limited host search and a minimal private claim-context endpoint. Claim requests have separate per-account/per-IP budgets. The shared limiter stores versioned SHA-256 key digests, redacts driver failures, and treats missing/malformed `RETURNING` data as a storage failure.
- Treat a claim as a request, not an ownership mutation. Record request and administrator decision as separate append-only moderation events.
- Require administrator review with a separately retained evidence/case reference and persist the explicit evidence-review attestation in both moderation and audit records. Before approval, re-read Supabase Auth and require a still-verified email that matches the canonical profile. Approval assigns the verified Supabase UID, clears legacy phone/UPI values, keeps the venue pending for publication review, and synchronizes host role through trusted server-side Auth. New host listing creation also requires verified email.
- Use a consistent parent-first row-lock order: venue → dependent lead/booking rows. New lead creation, quote submission, UTR submission, claim approval, admin ownership recovery and admin lead-status transitions follow the same order.
- The admin WhatsApp action is draft preparation only. A lead stays `new` until the admin confirms after manually sending; the server permits only the audited `new → pinged` transition on a published, owned venue.
- Do not imply that claim approval equals identity certification, physical inspection, safety accreditation, or publication.

**Consequences:** The guest catalog stays truthful; no host or payout data leaks to claim search; ownership is transferred only by an audited admin decision; inquiry/booking creation is serialized against claims. Secure evidence object storage, malware scanning, retention and appeal/revocation tooling remain outstanding requirements and are not delivered by this ADR.

## 10. Quality Requirements

| Quality Goal | Concrete Manifestation |
|---|---|
| Trust integrity | Manual UTR confirmation (ADR-002); owner-scoped storage; row-level Firestore rules |
| Zero operating cost | Every third-party dependency chosen has a genuinely usable free tier (TRD §7) |
| Phone-operable | No workflow in this document assumes a local GUI tool the founder can't run from Termux |
| Genuine discoverability | ADR-004 — no fabricated schema data, no indexed thin content |

## 11. Risks and Technical Debt

See [TRD.md §13](./TRD.md#13-technical-risks--debt) for the full, current list. One item worth surfacing at the architecture level specifically: **a `firebase-admin` major version bump remains deliberately deferred.** It would resolve the 12 remaining moderate/low findings from `npm audit` (see `docs/TRD.md` §12), but this SDK underlies every security-critical piece of this architecture — `adminAuth`, `adminDb`, custom claims, all Firestore transaction logic — and a major bump needs deliberate, tested verification against that full surface before shipping, not a reflexive dependency update.

The `agents/`, `council/`, `knowledge/` scaffolding noted as a risk in an earlier version of this document has since been designed and populated rather than removed — see ADR-005 above.

## 12. Glossary

See [PRD.md §12](./PRD.md#12-glossary) and [TRD.md §15](./TRD.md#15-glossary).
