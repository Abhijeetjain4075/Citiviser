# R-06 Journal and Media Integrity Report

**Date:** 2026-12-16
**Evidence:** R-05 Workstream B production inventory (read-only, 2026-12-15), `lib/cover.ts` and `lib/cover.test.ts`, local `public/journal/*.png`, production HTTP checks on 2026-12-16. No Cloudinary asset, database article, or production media was changed.

## 1. Article and cover inventory

| Category | Count | Notes |
|---|---:|---|
| Published articles (R-05 production inventory) | 122 | All existing published Journal articles reviewed in R-05. |
| Verified genuine override | 1 | `citiviser-png-transition-advisory` → `https://res.cloudinary.com/dxkbnsc8e/image/upload/v1774363073/kclauf4urhzgpuwn717a.png` |
| Articles needing genuine article-specific covers | 121 | Not satisfied by local placeholders or sample/demo images. |
| Local placeholder PNG assets | 32 | 1200×630 PNGs across 7 categories; reused deterministically when category/slug hash maps to the same variant. |
| Genuine article-specific covers in repository | 0 | No rights-cleared editorial originals are in the repository for the 121 articles. |
| Sample/demo covers in production inventory | 122 of 122 before resolver correction (R-05) | R-05 found all existing covers were demo/sample paths; production resolver now falls back to local placeholders. |
| Latest 24 articles category metadata | Mostly `NULL` (R-05) | Category inferred from slug/title for display/placeholder mapping; database not backfilled. |

## 2. Current resolver and rendering behavior

`lib/cover.ts` is the single cover resolver used by cards, detail pages, feed, announcements, metadata, and JSON-LD:

- Rejects sample/demo paths and non-HTTPS or non-allowlisted hosts (`lib/imageHosts.ts` allowlist includes `res.cloudinary.com`, approved image hosts).
- Accepts the one verified override URL and preserves it.
- Maps all other articles/categories deterministically to existing local `/journal/<category>-<n>.png` placeholders (seven categories).
- Has explicit handling for `NULL`/unexpected category to avoid broken image paths.
- Does not fabricate a genuine image claim: a placeholder is classified as a placeholder, not as editorial photography.

`lib/cover.test.ts` covers sample rejection, HTTPS/host rejection, verified override, all seven categories, NULL/unexpected safety, deterministic mapping, non-generic mapping, and existence of local assets; it passes in the R-06 suite.

## 3. Production observations (read-only, 2026-12-16)

- `GET https://citiviser.vercel.app/journal/venue-guide-0.png` → **200**, `image/png`, 16,021 bytes. This confirms the placeholder asset is deployed and served at `499880e`.
- `GET https://citiviser.vercel.app/blog/citiviser-png-transition-advisory` → **200**, `text/html`, 93,954 bytes (article detail renders).
- `GET /blog` → 200; `/feed.xml` and `/atom.xml` → 200; `/announcements` → 200; `/sitemap.xml` includes 123 blog URLs (122 detail + `/blog`).
- The successful 200 response for a placeholder **does not** establish genuine imagery acceptance. The 121-article genuine cover requirement remains incomplete.

## 4. Current R-06 code changes affecting media safety

- **F-035 (`app/admin/page.tsx`)**: admin cover upload now rejects files that are not `image/jpeg`, `image/png`, `image/webp`, or `image/avif`, and rejects files above 10 MB before posting to Cloudinary.
- **F-021 remains open**: the Cloudinary `citiviser_uploads` preset is unsigned; anyone with the public cloud name/preset can attempt uploads within the file-type limit. Quota abuse remains an owner/platform action (sign preset + server-signed upload with `CLOUDINARY_API_SECRET`).
- No upload, move, overwrite, or deletion of production Cloudinary assets was performed.

## 5. Remaining needs

1. Source **121** genuine, rights-cleared, article-specific cover images (or 121/122 depending reuse decision for the advisory image). Record source, licence, attribution, uploader, and article slug.
2. Obtain owner approval for a Cloudinary folder scheme (`citiviser/journal/<slug>/`) and upload process; use server-side validation and signed uploads.
3. Backfill category metadata for articles where category is `NULL` only with editorial verification, not fabricated inference in database.
4. After an approved deploy/data update, recheck cards, detail pages, announcements, feed, OpenGraph/Twitter metadata, and JSON-LD on production.

## 6. Verdict

**PARTIAL.** The fallback resolver prevents broken/sample covers and placeholders render correctly (confirmed 200 in production). Genuine editorial media remains missing for 121 of 122 articles, and Cloudinary uploads remain unsigned. Media integrity is **not** accepted as production-complete.
