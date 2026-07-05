# Citiviser — Documentation Index

| Document | Purpose | Audience |
|---|---|---|
| [PRD.md](./PRD.md) | What Citiviser is, who it's for, what it must do, and how success is measured | Anyone deciding what to build next |
| [TRD.md](./TRD.md) | The exact data model, server actions, and security requirements as actually implemented | Anyone implementing or debugging |
| [DESIGN.md](./DESIGN.md) | Why the system is shaped the way it is — architecture diagrams, trade-offs, and key decisions (ADRs) | Anyone evaluating a change to the architecture |
| [DEPLOYMENT.md](./DEPLOYMENT.md) | Original repo setup / GitHub upload steps | Reference for initial project setup — note: predates the current `middleware.ts`-free, `next.config.mjs`-based structure; defer to TRD §8 for current deployment reality |

**Reading order for a new contributor:** PRD → DESIGN → TRD. Start with *why*, then *how it's shaped*, then *the precise specification*.

All three living documents (PRD/TRD/DESIGN) should be updated in the same pull request as any change they describe — an outdated requirements doc is worse than no doc at all.
