# Citiviser — Documentation Index

| Document | Purpose | Audience |
|---|---|---|
| [PRD.md](./PRD.md) | What Citiviser is, who it's for, what it must do, and how success is measured | Anyone deciding what to build next |
| [TRD.md](./TRD.md) | The exact data model, server actions, and security requirements as actually implemented | Anyone implementing or debugging |
| [DESIGN.md](./DESIGN.md) | Why the system is shaped the way it is — architecture diagrams, trade-offs, and key decisions (ADRs) | Anyone evaluating a change to the architecture |
| [AGENT_BRIEFING.md](./AGENT_BRIEFING.md) | Distilled, must-not-violate operational brief for handing a coding task to an external agent (e.g. GLM 5.2) before Claude reviews its output | Whoever is dispatching a task to an outside model |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Repo setup, environment variables, and Firebase Console configuration | Updated to match the current repo structure and the real lead-based booking flow. Previously contained hardcoded real credential values (a Firebase API key and a Groq API key) — removed; if you're reading an older commit, treat any key shown in it as compromised and rotate at the source rather than trust that a later edit made it safe. |

**Reading order for a new contributor:** PRD → DESIGN → TRD. Start with *why*, then *how it's shaped*, then *the precise specification*.

See also [../SECURITY.md](../SECURITY.md) for the responsible disclosure policy.

All three living documents (PRD/TRD/DESIGN) should be updated in the same pull request as any change they describe — an outdated requirements doc is worse than no doc at all.
