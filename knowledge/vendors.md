# Vendors (External Dependencies)

Citiviser has no traditional business vendor relationships yet — no suppliers, no contracted agencies. What exists instead are the third-party technical services the platform depends on, which are the actual "external dependencies" worth tracking in the Kautilyan sense of knowing exactly what you rely on and where its limits are (see `docs/TRD.md` §7 for the authoritative version of this table).

| Dependency | Role | Cost Tier | Watch For |
|---|---|---|---|
| Firebase (Firestore, Auth, Storage) | Core backend | Spark (free) | Read/write quota ceilings as real usage grows |
| Vercel | Hosting, Server Actions, cron | Free tier | Function execution time limits (already relevant — see `docs/TRD.md` §12 on the `auto-blog` cron's 60-second `maxDuration`) |
| Groq | AI inference (chat, verification, negotiation) | Free tier | Request-rate limits; already mitigated with per-IP rate limiting on public endpoints |
| Cloudinary | Listing photo hosting | Free tier | Storage/bandwidth ceilings as listing photo volume grows |
| Resend | Transactional email | Free tier | Sending volume caps |
| GitHub Actions | Firebase rules/indexes/storage deployment | Free (included minutes) | This is a *deployment* dependency, not a runtime one — see `docs/DESIGN.md` §7 on why it's a separate deployment target from Vercel and has, in practice, gone silently un-triggered before |

**The `agents/treasury.md` charter applies here directly:** none of these currently cost money, which is a deliberate constraint (`docs/DESIGN.md` §2), not an accident. The moment any of these approaches its free-tier ceiling is the moment this file needs a real decision attached to it, not just a note that it happened.
