# The Arthashastra System — Methodology & Sourcing

## What This Is

Citiviser's internal operating framework — the `agents/`, `council/`, and `knowledge/` directories — is deliberately modeled on Kautilya's *Arthashastra*, an ancient Sanskrit treatise on statecraft, economics, and administration. This document explains the sourcing, the honest limits of that sourcing, and the mapping logic from a 2,000+-year-old text on running a kingdom to a present-day booking marketplace.

## Sourcing — What "Oldest Version" Actually Means Here

The original Arthashastra manuscript does not survive. What follows is the accurate chain of transmission, so the grounding below isn't overstated:

1. **Composition:** Traditionally attributed to Kautilya (also called Chanakya or Vishnugupta), chief advisor to Chandragupta Maurya, and traditionally dated to the 4th century BCE. Modern textual scholarship (stylistic analysis showing multiple authorship, and historical references anachronistic for the Mauryan period) suggests the text was compiled and expanded over a longer period, plausibly into the early centuries CE, incorporating genuinely older material. The authorship attribution to Kautilya remains the traditional and most historically significant one.
2. **Loss:** The text disappeared from circulation after roughly the 12th century CE and was known only through references in other classical works.
3. **Rediscovery:** In 1905, R. Shamasastry — a Sanskrit scholar and librarian at the Mysore Oriental Library — found a palm-leaf manuscript in the Grantha script (handed to the library by a pandit from the Tanjore district) and identified it as the lost Arthashastra.
4. **First publication:** Shamasastry transcribed and published the Sanskrit edition in 1909, then the first complete English translation in 1915 (Government Press, Bangalore).

**This 1915 Shamasastry translation is the oldest complete version practically accessible today**, and it is what this system's design is grounded in. It is in the public domain. The modern academic gold-standard critical edition is R.P. Kangle's three-volume work (1960–1965), which incorporates additional manuscripts discovered later (a Malayalam-script manuscript in Bavaria, a Devanagari fragment found in Gujarat) — referenced here for context but not the primary source for this document.

## The Text's Actual Structure (15 Books)

Only Books I and II, and VI–VII, are used directly below — these are the books that map onto an operating structure of roles. The others (III: Law, IV: Removal of Thorns/criminal justice, V: Conduct of Courtiers, VIII: Vices and Calamities, IX–XIII: warfare and sieges, XIV: Secret Means, XV: methodology) are acknowledged but not mapped into an agent role, since forcing a mapping where none genuinely fits would be exactly the kind of fabricated-signal mistake this project has spent real effort removing from its SEO surface (see `docs/DESIGN.md` ADR-004) — the same standard applies here.

## Mapping Logic (Honest, Not Forced)

| Agent File | Kautilyan Source | Why This Mapping, Specifically |
|---|---|---|
| `king.md` | Book I, Ch. I "The Life of a King" | The text opens with the king's own discipline and self-restraint before anything else — the founder's role here is modeled the same way: personal discipline precedes delegated authority. |
| `intelligence.md` | Book I, Ch. XI–XII "The Institution of Spies" | Kautilya's two-tier espionage system (fixed-post and wandering agents) maps cleanly onto market/competitive intelligence gathering — a genuinely close fit, not a stretch. |
| `treasury.md` | Book II, Ch. 6–7 "Collection of Revenue" / "Keeping up Accounts" | Adapted deliberately: Citiviser takes zero commission, so there is no state revenue to collect in the classical sense. This role instead governs the *guest's and host's* money moving correctly through the platform, and the platform's own free-tier operating costs. |
| `auditor.md` | Book II, Ch. 8 "Detection of Embezzlement" | The most directly applicable chapter in the entire text — its 40 cataloged fraud patterns and cross-examination method map almost one-to-one onto payment-fraud and double-booking prevention already built into the platform. |
| `builder.md` | Book II, Ch. 1–4 (Villages, Land, Forts, Buildings) | Infrastructure and construction, mapped onto engineering/technical build-out. |
| `expansion.md` | Books VI–VII, the Mandala theory and Shadgunya (Six-Fold Policy) | City-by-city market expansion strategy, mapped onto the six classical postures toward neighboring states. |
| `archivist.md` | Book II, Ch. 7 & 10 (Accounts, Royal Writs) | The weakest direct mapping of the seven — there is no single Kautilyan "Archivist" office. This is the closest reasonable fit (record-keeping duties within the accounts/writs chapters), presented honestly as a synthesis rather than a literal office. |

## What This System Is and Isn't

This is a **decision-making and documentation framework** — a structured way to think through founder discipline, competitive awareness, financial integrity, fraud prevention, infrastructure planning, market expansion, and record-keeping, each grounded in a genuinely old and well-regarded text on exactly those subjects. It is not, and should not be presented as, an actual autonomous multi-agent software system unless and until one is deliberately built — the `agents/*.md` files are role charters for how decisions in each domain get made, not running code.
