# R-06.1 Cloudinary and Media Report

**Date:** 2026-12-16
**Code commit:** `20064770d3c4600b8b71b4a78a82a186b5b408ce`
**Scope:** Cloudinary upload preset, media validation, Journal covers (F-012, F-021, F-029).

## 1. Cloudinary preset observation (read-only)

- Preset `citiviser_uploads` was inspected through available read-only integration data.
- Confirmed: preset is **unsigned**; allowed formats are `jpg`, `jpeg`, `png`, `webp`, `avif`.
- No preset, asset, or Cloudinary setting was modified. No Cloudinary secret is available to this run.

## 2. Application-side media controls

From R-06 and retained on this branch:
- Admin cover upload path checks MIME against JPEG/PNG/WebP/AVIF and enforces a 10 MB size cap (`app/admin/page.tsx`).
- Cover resolver rejects demo/sample paths and enforces HTTPS/host allowlist with deterministic category placeholders.
- `lib/cover.test.ts` and upload-related tests pass in the full suite.

R-06.1 does not expand Cloudinary client-side handling beyond existing safeguards; signed uploads require a server route and `CLOUDINARY_API_SECRET`, which is an owner/secret action.

## 3. Journal cover evidence

- Production had 122 published articles at R-06; 121 lacked genuine article-specific covers and 1 had a verified override; 32 local placeholders were reused.
- Fresh read-only check on 2026-12-16: `https://citiviser.vercel.app/journal/venue-guide-0.png` returns `200 image/png` (placeholder asset).
- Placeholder images are deterministic and rights-safe, but they are not genuine editorial photos. Editorial acceptance remains incomplete until genuine rights-cleared covers are uploaded/assigned.

## 4. Risks and blockers

| Item | Status | Owner action |
|---|---|---|
| Unsigned preset `citiviser_uploads` | Open (F-021) | Move to signed uploads or server-mediated upload with `CLOUDINARY_API_SECRET`; restrict allowed formats/size in preset |
| Client-visible upload capability | Partial (F-012) | Decide signed vs unsigned product model; add server rate limiting if signed route introduced |
| 121 Journal covers missing genuine art | Partial (F-029) | Editorial selection/upload of rights-cleared assets |
| Quota abuse via unsigned preset | Open | Cloudinary console restriction or signed route |

## 5. What was verified vs not

Verified:
- Preset unsigned status and allowed formats (read-only).
- Production placeholder asset is served.
- Application MIME/size validation test suite passes.

Not verified:
- Cloudinary dashboard quota/usage and transform settings.
- Actual upload through the production UI (no browser session; would mutate media quota).
- Signed upload behavior (not implemented).

## 6. Verdict

No Cloudinary assets or settings were modified. Media handling is improved at the application boundary, but preset hardening and genuine cover art remain owner/editorial blockers.
