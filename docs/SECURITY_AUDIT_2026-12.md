# Security Audit — 2026-12-12, corrected 2026-12-14

Scope: the Citiviser deployment (`citiviser.vercel.app`), the Citiviser
Cloudinary cloud, the Citiviser Vercel project and the application code in this
repository.

Citiviser and Commonline are two separate products with separate accounts. This
page only reports Citiviser. It records what was checked, what was found and what
was changed. It is not a penetration test and it is not a compliance statement.

## 1. Accounts and projects

Measured on 2026-12-14.

| Service | Account or project | State | Belongs to |
| --- | --- | --- | --- |
| Cloudinary | cloud `dxkbnsc8e`, preset `citiviser_uploads` | Free plan | **Citiviser** |
| Vercel | project `citiviser`, team `Abhijeet Jain's projects` | hobby, `icn1` | **Citiviser** |
| Supabase | org `therealabhijeetjain@gmail.com's Org`, project `apfmhmxwtnyegmuvudkf`, `ap-southeast-2` | ACTIVE_HEALTHY | Not read by the live Citiviser site |
| Supabase | org `Commonline`, project `zoqtsuvnwcukbqahgpom`, `ap-southeast-1` | ACTIVE_HEALTHY | Commonline only |
| Cloudinary | cloud `cluahpxi`, preset `ml_default` | — | Commonline only |

How the Citiviser cloud was identified: `CLOUDINARY_GET_CONFIG` on the connected
account returns `cloud_name: dxkbnsc8e`, and every Cloudinary image on the live
home page is served from `res.cloudinary.com/dxkbnsc8e`. The connected account is
therefore Citiviser's. It is not the Commonline cloud `cluahpxi`.

**Citiviser's Supabase project could not be reached.** The Vercel production
variable `NEXT_PUBLIC_SUPABASE_URL` was decrypted for this audit and holds
`https://ckdcdelruphylesnmwjv.supabase.co`. That host resolves and answers on
`/auth/v1/health` with `401 {"message":"No API key found in request"}`, so the
project is live. The repository confirms the same ref: `supabase/functions/mcp/index.ts`
and `scripts/mcp_live_smoke.py` use it as Citiviser's issuer. All four connected
Supabase accounts return `403 Forbidden` for that ref. It is neither
`apfmhmxwtnyegmuvudkf` nor the Commonline project.

Consequences:

- Citiviser's Auth settings (redirect allowlist, password policy, providers,
  email sender) were **not** read and **not** changed in this audit.
- Citiviser's venue, lead and booking tables sit in Postgres behind
  `DATABASE_URL`, which Vercel fills from its Neon integration (`POSTGRES_*`).
  They are not in either visible Supabase project.
- A Supabase finding against the Commonline project is not a Citiviser finding,
  and a fix must never be applied to Commonline as if it were Citiviser.

### 1a. Correction of the first pass

The 2026-12-12 version of this page made a scope error. It said Citiviser used the
Commonline Supabase project, and it changed that project:

- it added `https://citiviser.vercel.app` and `https://citiviser.vercel.app/**`
  to Commonline's `uri_allow_list`;
- it raised Commonline's `password_min_length` from 8 to 12.

Both are reverted. The allowlist now holds only the Commonline URLs and
`localhost:3000`, and `password_min_length` reads 8 again. Both were read back
after the change. No Citiviser setting was changed, because no connected tool can
reach the Citiviser project.

## 2. Findings and status

### Fixed in this review

1. **The Cloudinary upload preset had no file-type limit.** `citiviser_uploads`
   was unsigned and accepted any format. It now allows only
   `jpg, jpeg, png, webp, avif`. `overwrite: false`, `unique_filename: true` and
   `type: upload` were set explicitly at the same time. Read back and confirmed.
2. **`dompurify` was exposed to GHSA-qm7q-q8h9-jg8q / GHSA-hrxw-jjj6-2g2j** (high,
   `SAFE_FOR_TEMPLATES` re-parse bypass). `npm audit fix` moved it to `3.5.1`.
   `npm audit --omit=dev` now reports 4 moderate and 0 high.

### Open, with the exact next action

3. **Cloudinary uploads are unsigned.** `app/host/listings/page.tsx`,
   `app/host/HostClient.tsx` and `app/admin/press-desk/page.tsx` post a file to
   `https://api.cloudinary.com/v1_1/dxkbnsc8e/image/upload` with
   `upload_preset=citiviser_uploads` and no signature. Anyone who copies the cloud
   name and preset from the page can upload into this account and consume the Free
   plan quota. The cloud name and preset are public values, so hiding them changes
   nothing. The format limit above lowers the damage but does not stop uploads.

   Next action: in the Cloudinary console set the preset to **Signed**, add
   `CLOUDINARY_API_SECRET` to Vercel (production only), and post `signature`,
   `timestamp` and `api_key` from a route that requires a signed-in host. The
   secret must never reach the browser. The Free plan also caps upload size at
   10 MB per asset, so a single request cannot exceed that.

4. **Citiviser's Supabase Auth settings are unknown.** The project
   `ckdcdelruphylesnmwjv` returns 403 to every connected account. Connect the
   Supabase account that owns it, then check: `site_url`,
   `uri_allow_list` (must contain `https://citiviser.vercel.app/**`),
   `password_min_length`, email confirmation, enabled providers, and
   `security_captcha_enabled`.

5. **Database SSL enforcement is unknown for Citiviser.** It is off on the
   Commonline project (`ssl_enforcement: false`), which is Commonline's business,
   not Citiviser's. For Citiviser, open the dashboard for
   `ckdcdelruphylesnmwjv` → Project Settings → Database → SSL enforcement and
   confirm it is on. `DATABASE_URL` should keep `sslmode=require`.

6. **Network restrictions are unknown for Citiviser.** On the visible projects
   they are the Supabase default `0.0.0.0/0` and `::/0`. Vercel serverless
   functions have no fixed egress on the hobby plan, so do not add a guessed CIDR.

7. **Commonline-only findings, listed so they are not mistaken for Citiviser.**
   These belong to the Commonline project and need no Citiviser action:
   `public.debug_auth_uid()` has a mutable `search_path`; `anon` can execute
   `public.poll_results_for_posts(uuid[])` (benign: poll tallies are public there);
   `password_hibp_enabled` is blocked by the Pro plan gate; `rate_limit_email_sent`
   needs custom SMTP; five tables have RLS on with no policy (deny-all by design).

### Checked and found sound in this repository

- Every cron-style route (`/api/cron/*`, `/api/seo/index-all`,
  `/api/scraper/fuel-pump`) uses `lib/cronAuth.checkCronAuth`, which fails closed
  when `CRON_SECRET` is unset and compares with `timingSafeEqual`.
- Every non-public API route calls `requireAuth`, `requireAdmin` or
  `requireApiAuth` before touching data, and each returns a bounded, explicit
  column projection. No route returns host email, phone, UPI ID or owner UID.
- `proxy.ts` verifies claims with Supabase `getClaims()` for `/admin/*` and the
  protected `/host`, `/guest`, `/booking`, `/notification` trees. It never trusts
  a decoded, unsigned token.
- `lib/safeUrl.ts` blocks DNS rebinding, non-public IPs, credentials in URLs and
  redirect chains, and pins the resolved address into the TLS agent.
- `lib/imageHosts.ts` is the single host allowlist for stored and rendered images.
- No `child_process`, `eval`, `new Function` or `document.write` in `app/`,
  `components/` or `lib/`. Every `dangerouslySetInnerHTML` call is either
  `serializeJsonLd()` output or `sanitizeHtmlUniversal()` output.
- The service-role key is read only in `lib/supabase/server.ts`, which is
  `server-only`.
- 2026-12-14 TLS check on `citiviser.vercel.app`: TLS 1.3, hybrid
  `X25519MLKEM768`, cipher `TLS_AES_128_GCM_SHA256`, verified chain. See
  `SECURITY.md` for the post-quantum posture.

## 3. Residual risks that need a product decision

- The Auth session cookie is readable by page JavaScript, because the browser
  Supabase client needs it for token refresh. An XSS that the CSP misses can
  therefore steal a session. A nonce-based CSP is the lasting fix; it forces every
  page to render per request, which conflicts with the current CDN strategy.
- `NEXT_PUBLIC_ADMIN_EMAIL` publishes the break-glass admin address. Admin power
  still needs a verified session for that exact address, so this is disclosure,
  not access.
- `/api/health` returns the short commit SHA and process uptime. Useful for
  operations, mild for an attacker.
- The Cloudinary account is on the Free plan: 25 credits per month, 10 MB per
  image. An unsigned upload endpoint is the main way that quota can be burned.
