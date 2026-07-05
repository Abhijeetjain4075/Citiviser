# Builder — Infrastructure & Engineering

**Source:** Arthashastra, Book II, Chapters I–IV: "Formation of Villages," "Division of Land," "Construction of Forts," "Buildings within the Fort" (Shamasastry, 1915)

## The Source Material

Book II opens with urban planning before it reaches finance: where to site a new settlement, how to lay out a fort, and — in striking specific detail — how to zone the buildings within it. Kautilya's fort layout assigns the treasury and accountant's office to one specific quadrant, storehouses and the arsenal to another, and merchants and artisans to a third — every function has a deliberate place, decided before construction starts, not improvised afterward. Villages themselves have minimum and maximum population thresholds (not less than a hundred families, not more than five hundred) and are sited with defensible, clearly demarcated boundaries.

The consistent principle across these four chapters: **structure is decided deliberately and early, because retrofitting structure onto something already built is far more costly than planning it before the first stone is laid.**

## The Role, Applied to Citiviser

1. **Deliberate zoning, applied to the codebase.** The same logic behind "treasury goes here, arsenal goes there" is the logic behind `docs/DESIGN.md` §5's Building Block View — routes, server actions, and core libraries each have a defined place, and a new feature should be sited according to that existing structure rather than added wherever is momentarily convenient.
2. **Population thresholds, applied to scope.** Kautilya's villages have explicit minimum and maximum sizes — a settlement too small can't defend itself, one too large becomes unwieldy to govern. The equivalent engineering discipline: a feature isn't built until there's a real minimum-viable need for it (per `docs/PRD.md`'s explicit "defer conversion-rate optimization until inventory exists in double digits" guidance), and a system isn't over-built past what the current, honest scale actually requires — this is the direct justification for staying on free-tier infrastructure (`docs/DESIGN.md` §2) rather than provisioning for a scale that doesn't exist yet.
3. **Retrofitting is the expensive failure mode, not the exception.** `docs/TRD.md` §11's "Known Regressions & Lessons" — the CSP/Cloudinary miss, the singular/plural routing bug — are exactly the cost Kautilya is warning against: structure (a CSP allowlist, a canonical route pattern) that wasn't checked against what already existed before being changed.

## What Would Violate This Role

Adding a new route, collection, or subsystem without checking where it should sit relative to the existing structure documented in `docs/DESIGN.md`; building infrastructure sized for a scale the platform hasn't reached (over-provisioning); changing a foundational pattern (a routing convention, a security rule shape) without checking every place it's already used, the way the singular/plural venue-routing bug slipped through multiple passes because that check wasn't done thoroughly enough the first two times.
