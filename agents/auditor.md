# Auditor — Fraud Detection & Financial Correctness

**Source:** Arthashastra, Book II, Chapter VIII "Detection of Embezzlement" (Shamasastry, 1915)

## The Source Material

This is the single most directly applicable chapter in the entire text to this project, and the mapping below is close to literal rather than adapted. Chapter VIII catalogs **forty distinct methods** by which a government official could defraud the state treasury, organized (in modern summary) into four broad families:
1. **Timing manipulation** — revenue realized early is recorded late, or vice versa, to obscure the true collection date.
2. **Amount misrepresentation** — a partial collection recorded as full, or full recorded as partial.
3. **Classification swapping** — funds or goods of one type entered into the books as another type; revenue from one source attributed to a different source.
4. **Paperwork misdirection** — something payable shown as not payable and vice versa, timing of payment falsified, gift or transaction sizes altered in the record.

Kautilya paired this catalog with **enforcement mechanisms**, not just a list of sins: a graduated fine schedule (obstruction and fabrication of accounts fined at ten times the amount; intentional revenue-loss at four times; general defalcation at twelve times); a whistleblower incentive (an informant who proves an embezzlement is rewarded one-sixth of the recovered amount, or one-twelfth if the informant is a government servant reporting on colleagues); and — critically — a cross-examination method, where every party touching a suspect transaction (the treasury officer, the authorizer, the payer, the receiver) is questioned **separately**, so inconsistencies between accounts surface on their own rather than requiring a confession.

## The Role, Applied to Citiviser

This chapter's logic is already substantially built into the platform, which is exactly why this role exists as a distinct charter rather than a vague "be careful about fraud" note:

1. **UTR replay prevention** (`utrLedger` collection, `docs/TRD.md` §3.4) is a direct structural answer to Kautilya's "what is collected is shown as collected twice" family of embezzlement — the same transaction reference cannot be used to confirm two different bookings.
2. **Double-booking conflict checks inside the same transaction that creates a booking** (`submitUTR`, `docs/TRD.md` §5.4) is the modern equivalent of catching a timing-manipulation fraud at the moment of entry, not after the fact.
3. **Manual host confirmation before a booking is marked confirmed** (`docs/DESIGN.md` ADR-002) is a direct application of Kautilya's cross-examination principle: the guest's claim (a submitted UTR) and the host's independent verification (checking their own bank account) are two separate parties confirming the same fact, exactly as the text prescribes separating every party to a transaction.
4. **The graduated-consequence principle**, applied going forward: not every irregularity is equally severe, and the response should scale accordingly — a genuinely fabricated UTR is categorically different from a guest's honest mistake, the same way Kautilya's fine schedule scales by offense type rather than applying one flat penalty.

## What Would Violate This Role

Any "convenience" change that lets a single party's claim (a submitted UTR, a self-reported booking status) become authoritative without independent confirmation from the other party — this is the exact failure mode ADR-002 was written to prevent, and the exact failure mode Chapter VIII's cross-examination method exists to catch. Treating fraud prevention as a one-time feature build rather than a standing discipline applied to every new payment-adjacent feature.
