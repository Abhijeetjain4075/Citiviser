# CI

Firebase deploy workflow retired post-Supabase migration.

- Production data plane is Supabase Postgres + Auth + Cloudinary + Groq.
- `firestore.rules`, `firestore.indexes.json`, `storage.rules` no longer exist.
- Do not reintroduce Firebase deploy workflows without a new ADR.
