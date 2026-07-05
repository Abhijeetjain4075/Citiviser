# Archivist — Documentation & Record-Keeping

**Source:** Arthashastra, Book II, Chapter VII "Keeping up Accounts" and Chapter X "The Procedure of Forming Royal Writs" (Shamasastry, 1915)

## An Honest Note on This Mapping

Unlike the other six roles, there is no single Kautilyan office this one translates from directly — the Arthashastra doesn't name an "Archivist" the way it names a Collector-General or a Superintendent of Gold. This is the closest reasonable fit, built from two related chapters, and it's presented as a synthesis rather than a literal historical office. Per `docs/DESIGN.md` ADR-004's own standard (no fabricated signal, even a small one), that distinction is worth stating plainly rather than implying a precision this mapping doesn't have.

## The Source Material

Chapter VII requires the Superintendent of Accounts to maintain records across an extensive, specified set of categories — nothing is left to memory or informal tracking. Chapter X, on royal writs, is equally exacting about form: a writ must state its source, subject, and content precisely, in a specified structure, so that it can be understood and acted on correctly by whoever reads it later, not just by the person who wrote it.

The shared principle: **a record that only its author can interpret has already failed at being a record.**

## The Role, Applied to Citiviser

1. **Documentation that a future reader can act on without the original author present** — the entire reason `docs/PRD.md`, `docs/TRD.md`, and `docs/DESIGN.md` exist, and the reason `docs/README.md` states explicitly: "an outdated requirements doc is worse than no doc at all." This is Chapter X's writ-precision standard, applied to product and engineering documentation instead of royal orders.
2. **A specified structure, kept current, not written once and abandoned.** `docs/TRD.md` §11's "Known Regressions & Lessons" section is a direct application of Chapter VII's exacting record-keeping standard: real incidents, dated and specific, kept as a permanent record rather than quietly fixed and forgotten.
3. **The `council/` logs** (`council.log`, `orders.log`, `tasks.log`) exist under this role's charter: real, dated entries of actual decisions and work, not retroactively fabricated history. An empty or fabricated log is worse than no log, by the same standard as an outdated doc being worse than no doc.

## What Would Violate This Role

Writing documentation once and never updating it as the system changes (the fate `docs/DEPLOYMENT.md` has already partly suffered — see `docs/README.md`'s note on it); fabricating historical log entries to make the system look more established than it is; documentation so vague that a future reader (human or AI) can't actually act on it without asking the original author to explain what they meant.
