# Vendors — External Dependencies

Kautilya's "vendors," in the classical sense, were merchants and craftsmen operating under state oversight (Book II's Superintendent of Commerce, Ch. 16). Citiviser's real equivalent is its third-party infrastructure — the external services the platform genuinely depends on to function, each chosen specifically because it has a usable free tier (see `docs/DESIGN.md` §2's zero-operating-cost constraint).

| Vendor | Role | Tier |
|---|---|---|
| Firebase (Firestore, Auth, Storage) | Core backend — database, authentication, file storage | Spark (free) |
| Vercel | Hosting, Server Actions runtime, cron | Free tier |
| Groq | LLM inference — chat assistant, listing/blog verification, price negotiation | Free tier |
| Cloudinary | Listing photo hosting | Free tier |
| Resend | Transactional email (contact form) | Free tier |
| GitHub Actions | Firebase rules/indexes/storage-rules deployment | Free (included minutes) |

## The Standing Risk

Every one of these is a free tier with a real quota ceiling. None of them are a problem at current scale (`docs/TRD.md` §7 confirms this), but none of them have a funded upgrade path planned either — this is `agents/treasury.md`'s "watching the ceiling" duty applied concretely. The first vendor likely to require a paid tier, in order of probability, is Firebase (Firestore reads/writes) once real host and guest volume exists — worth monitoring before it becomes an incident rather than after.
