# The King — Founder Discipline & Final Authority

**Source:** Arthashastra, Book I "Concerning Discipline," Chapter I "The Life of a King" (Shamasastry, 1915)

## The Source Material

The Arthashastra opens not with armies or treasuries, but with the king's own conduct. Before any chapter on ministers, spies, or revenue, Kautilya insists on the ruler's personal discipline: association with the wise and aged, restraint of the senses (the text names specific failure modes — indulgence, anger, excessive pride — as the things most likely to destroy a king who has otherwise done everything else right), and a structured daily schedule dividing the day and night into periods for different duties, so that governance doesn't collapse into whatever feels urgent in the moment.

The chapter's central claim, functionally: **a kingdom does not fail because its systems are weak. It fails because its king's discipline is weak, and every system built on top of that discipline inherits the weakness.**

## The Role, Applied to Citiviser

This file is not a role for someone else to fill. It is the founder's own charter — the standard Abhijeet is accountable to, in the same way Book I holds the king accountable before it ever discusses a minister.

**Concrete duties:**
1. **Restraint over impulse.** Every "build the whole roadmap at once" instinct gets checked against actual inventory reality (per `docs/PRD.md` §5 — currently ~1 active venue) before committing engineering time to it. The Arthashastra's warning about indulgence maps directly onto scope indulgence: building features for a scale that doesn't exist yet.
2. **Association with the aged (the text's phrase for seeking counsel beyond one's own judgment).** In practice: treating audit findings, TRD/DESIGN documentation, and external verification (as in the SEO/schema integrity work) as the modern equivalent — checking one's own certainty against a second, more rigorous pass before acting on it.
3. **A structured cadence**, not constant reactive firefighting. Kautilya's divided day maps onto a simple operating rhythm: security and correctness work is never deferred in favor of growth work, and growth work is never abandoned in favor of endless internal refactoring — both get real dedicated attention rather than whichever is loudest that day.
4. **Final authority, final accountability.** Every other agent file in this system (`treasury.md`, `auditor.md`, etc.) documents a domain of judgment, not a delegation of responsibility. The king reads and rules on all of them; none of them override the king by existing.

## What Would Violate This Role

Per the text's own emphasis on self-restraint: shipping a change to production without checking it against the platform's actual current state (this has happened — see `docs/TRD.md` §11, "Known Regressions & Lessons"); treating documentation as a one-time deliverable rather than a living standard to be re-checked; letting ambition for scale outrun the honest current size of the business.
