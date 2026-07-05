# Vision

## The Core Bet

India's venue-booking market — banquet halls, farmhouses, resorts, homestays, wedding venues — is dominated by broker-driven discovery, especially outside the top metros: WhatsApp groups, unverified listings, opaque pricing with a hidden commission already baked in before a guest even sees a number. Citiviser's bet is that a genuinely zero-commission, direct-to-host, AI-assisted-verification model is both technically buildable on free infrastructure and a real enough difference that it can win trust broker-driven platforms structurally cannot offer, because their revenue model requires the thing Citiviser refuses to do.

## What "Zero Commission" Actually Means Here

Not a promotional price point that could change later — `platformFee` is a literal `0` in the data model (see `docs/TRD.md` §3.3), and payment never routes through the platform at all (see `docs/DESIGN.md` §3's Context diagram — the UPI payment flow is explicitly outside the system boundary). This is an architectural fact, not a marketing claim, and any future monetization idea has to be checked against whether it quietly undoes this (see `agents/treasury.md`).

## Who This Is For

Two people, described in `docs/PRD.md` §3: a guest planning an event who wants the real price without a broker's margin hidden in it, and a host — often not especially technical, often reachable mainly by phone rather than a polished web presence — who currently loses 10–20% of every booking to a broker and has no direct digital storefront of their own.

## The Honest Current State

As of this document: substantially one real active venue. Every other ambition in this vision — 31 target cities, AI-verified trust infrastructure, a concierge assistant — is real, built, and technically sound, and none of it matters yet at the scale that determines whether Citiviser succeeds. Host acquisition, not feature-building, is the actual constraint (see `docs/PRD.md` §5 and §10). This document exists to keep that fact in view even as the rest of the system gets more sophisticated.

## Geographic Strategy

Tier-2 and Tier-3 Indian cities are the deliberate focus, not an afterthought to metro coverage — this is where broker dependence is most acute and where a direct, zero-commission channel is most genuinely new to the market, rather than one more app competing in an already-crowded metro space. See `agents/expansion.md` for how city-by-city strategy is reasoned about.
