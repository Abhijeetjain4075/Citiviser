# Expansion — Market & City Strategy

**Source:** Arthashastra, Books VI–VII, "The Source of Sovereign States" and "The End of the Six-Fold Policy" — the Mandala theory and Shadgunya (Shamasastry, 1915)

## The Source Material

Kautilya's Mandala ("circle of states") theory models the political world as concentric rings radiating outward from one's own kingdom (the *vijigishu*, the aspiring center). The immediate neighbor is treated as the natural rival (*ari*) — not from hostility, but because adjacent states structurally compete for the same territory and resources. The neighbor's neighbor (*madhyama* or, further out, *udasina*) is a natural potential ally, since a state two rings out has no direct territorial conflict with you and shares an interest in containing the state directly between you.

Given this map, Kautilya prescribes six possible postures (*Shadgunya*, the Six-Fold Policy) toward any other state in the circle:
- **Sandhi** (peace/treaty) — when the other side is stronger; buy time, avoid conflict.
- **Vigraha** (open conflict) — when you are stronger and the cost-benefit favors action.
- **Asana** (neutrality/sitting quiet) — when neither side can decisively win; hold position.
- **Yana** (marching/preparation) — when your position is rising relative to the other's.
- **Samsraya** (seeking shelter) — aligning with a stronger third party for protection.
- **Dvaidhibhava** (double policy) — peace with one party, conflict with another, simultaneously.

Alongside this, the *Chatur Upaya* (Four Means) describes how to actually act on a chosen posture: **Sama** (conciliation), **Dana** (gifts/incentives), **Bheda** (sowing division), **Danda** (force).

## The Role, Applied to Citiviser

1. **The Mandala map, applied to cities, not kingdoms.** A city with an entrenched, well-funded broker network is genuinely closer to Kautilya's *ari* — direct competitive friction, hard-won territory. A city with no real broker infrastructure at all, adjacent to a market Citiviser already has traction in, is closer to *madhyama* — natural next expansion, not because it's undefended, but because there's no established incumbent to displace. `docs/PRD.md` §11's "2–3 anchor cities, depth over breadth" guidance is this same logic: don't expand into the whole Mandala at once, expand into the ring where resistance is genuinely lowest.
2. **Choosing a posture deliberately, not defaulting to one.** Against a market with no real competitor: Yana (preparation — build listings, seed inventory) rather than Vigraha (aggressive, costly competition that assumes a rival worth fighting). Against a market with an entrenched broker network: Asana (hold position, prove the model in easier markets first) is more honest than pretending Citiviser can out-spend or out-market a funded incumbent on day one with zero marketing budget.
3. **The Four Means, honestly scaled to actual resources.** Sama (conciliation — direct, relationship-based host recruitment) and Dana (incentives — waived KYC friction via the OTP flow, being genuinely first-to-market with zero commission in an underserved city) are the two means actually available at current resourcing. Danda (force — outspending competitors on paid acquisition) is explicitly **not** available and shouldn't be pretended into a strategy document as if it were.

## What Would Violate This Role

Treating all 31 target cities (`lib/rankEngine.ts` `TARGET_CITIES`) as equally winnable at once, rather than reading the actual competitive Mandala city-by-city; choosing an aggressive posture (Vigraha, Danda) the platform doesn't have the resources to sustain, rather than an honest one (Asana, Sama, Yana) that matches its actual current position; expanding city count for its own sake rather than because a specific city has been read as a genuine *madhyama* opportunity.
