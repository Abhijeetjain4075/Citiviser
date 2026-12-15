# R-05 Workstream B — Citiviser Journal Image Integrity

**Verdict: PARTIAL — correction built and tested, not deployed; genuine imagery still missing**

Branch: `freebuff/09ff0a730e71fab52c0318a2`
Implementation commit: `dff10126f53b890527daf9f052be5d8b190f8afc`

## Root cause

- All published Blog covers in production were Cloudinary demo values. `lib/cover.ts` correctly rejected `/samples/` and `cld-sample`, but then used a small category/Unsplash map. `app/blog/page.tsx` had a separate map and only used it for empty covers. Pages, cards, categories and metadata had drifted apart.
- Latest articles have NULL categories and all 24 raw `cover_image` values are demo assets. With no valid article image, cards collapsed to one generic fallback.

## Fresh production inventory (read-only, 2026-12-15)

- Published, non-deleted articles: **122**
- Distinct non-empty cover values: **89**
- Empty covers: **0**
- Demo/sample covers: **122**
- NULL categories: **60** (remaining: 51 Venue Guide, 6 Wedding Tips, 5 Corporate Events)
- Latest 24: all 24 raw covers contain `/samples/` or `cld-sample`; 23 of the latest 24 have NULL category. `citiviser-png-transition-advisory` has the only verified genuine article override (`kclauf4urhzgpuwn717a`).
- Cloudinary inventory: dedicated folders `citiviser` and `samples`; `citiviser/venues` has only temporary venue assets. No `citiviser/journal` folder and no Journal-specific assets. No assets were changed.

## Implemented resolution rules

- `isAllowedImageUrl()` still rejects Cloudinary samples, non-HTTPS, credentials/fragments/ports, and untrusted hosts. No safeguard was removed.
- `KNOWN_COVERS` preserves the verified PNG-advisory genuine asset.
- Invalid/demo/empty covers resolve to deterministic on-site PNG placeholders under `public/journal/`.
- Seven supported categories are mapped: Venue Guide, Wedding Tips, Corporate Events, Travel & Stays, Host Guide, Platform Updates, City Spotlights. NULL/unexpected categories are inferred from slug/title when safe, otherwise use neutral `Journal`.
- Each category has four honest 1200×630 PNG variants. Images say “Editorial placeholder” and “Not a real venue photo”. They are deterministic FNV-hash variants, not random images and not venue photographs.
- Same resolver is used by `/blog`, `BlogCard`, `/blog/[slug]` metadata/JSON-LD, `/announcements`, `feed.xml`, and auto-blog cover generation. Auto-blog no longer calls the random Pollinations URL endpoint.

## Slug-level latest-24 mapping

- `citiviser-png-transition-advisory` → verified Cloudinary asset `kclauf4urhzgpuwn717a.png`.
- 23 latest NULL-category articles infer from slug/title:
  - Venue Guide (15): bhopal-conference-rooms-monsoon-guide-h4nf, luxury-homestay-in-surat-during-monsoon-j3y5, party-lawns-in-rajkot-during-monsoon-sd33, luxury-homestays-in-udaipur-during-monsoon-3akr, jodhpur-rooftop-venues-monsoon-39lj, lucknow-conference-rooms-monsoon-lqjv, farmhouse-in-patna-during-monsoon-s1pi, ahmedabad-banquet-halls-monsoon-guide-slp7, rooftop-venues-in-ludhiana-during-monsoon-wm1h, kanpur-farmhouse-monsoon-guide-m3re, ranchi-banquet-halls-monsoon-guide-9obq, conference-rooms-in-vadodara-cz5n, kanpur-premium-resorts-monsoon-guide-i6hq, conference-rooms-in-lucknow-summer-22b2, rooftop-venues-in-chennai-summer-qgrx.
  - Wedding Tips (4): madurai-marriage-gardens-monsoon-guide-o835, madurai-marriage-gardens-monsoon-guide-i3t3, vadodara-marriage-gardens-monsoon-guide-4s4m, lucknow-marriage-garden-summer-2g3k.
  - Corporate Events (3): ranchi-corporate-retreats-monsoon-3klt, corporate-retreats-in-nagpur-xiih, corporate-retreat-kanpur-summer-szp1.
  - Travel & Stays (1): premium-resort-in-ahmedabad-during-monsoon-cvwt (title “Monsoon Getaway”).
- Each selected placeholder file exists in `public/journal/`. They are **not** 23 unique genuine covers; placeholder variants are reused deterministically where hashes match. All 121 non-overridden articles still need rights-cleared, article-specific covers.

## Proposed Cloudinary editorial organization

- Create `citiviser/journal/<slug>/` only after separate approval. Store original rights-cleared files with source, licence, attribution, uploader and article slug in tags/context.
- Proposed upload flow: validate MIME/content/size/dimensions server-side, require authentication and a signed/server upload path, reject demo/sample paths, write metadata, and emit a consistent `secure_url`.
- Required manifest: 122 article-specific assets (or 121 if the PNG advisory asset is reused). Current assets are insufficient. No production upload/move/delete was performed.

## Tests and checks

- `lib/cover.test.ts` (12) covers sample rejection, HTTPS and host rejection, verified override, all seven categories, NULL/unexpected safety, deterministic mapping, non-generic mapping and existing asset files.
- Full suite: `npx vitest run` exit 0 (462 passed, 7 skipped); coverage exit 0; `npx tsc --noEmit` exit 0; `npm run lint` exit 0; `npx next build` exit 0.
- Local placeholder assets are 32 valid PNGs (1200×630) and were visually checked.
- Production currently serves old code: `https://citiviser.vercel.app/journal/venue-guide-0.png` returned 404. No production visual comparison was possible until an approved deploy.
- No production asset or database writes were made.

## Remaining work and approval

1. Review and approve deployment of this branch.
2. Source 121 genuine, rights-cleared cover assets at ₹0 or approved budget; record provenance/attribution.
3. After approval, establish `citiviser/journal` and upload with metadata; update articles through an approved editorial migration.
4. Recheck cards, detail pages, announcements and social metadata on production.
