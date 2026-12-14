# Security Policy

Citiviser handles guest and host personal information (names, phone numbers, event details) and facilitates direct UPI payments between guests and hosts. We take vulnerabilities affecting either seriously.

## Scope

**In scope:**
- The production application at the deployed domain and any subdomain of it
- Server Actions and API routes under `/api/*`
- Supabase Auth + Postgres RLS (defense-in-depth; app uses service-role bypass) + Cloudinary upload constraints
- Authentication and authorization flows (Google OAuth, email OTP, Supabase app_metadata roles, ADMIN_EMAIL break-glass)

**Explicitly out of scope:**
- Citiviser never holds, processes, or has technical access to guest or host UPI funds — payment goes directly from a guest's UPI app to a host's own UPI ID (see `docs/DESIGN.md` for the architecture). Reports assuming Citiviser holds funds in an intermediary account don't apply to this system.
- Third-party services we depend on but don't control (Supabase, Neon, Vercel, Groq, Cloudinary, Resend) — please report those directly to the respective vendor.
- Social engineering, physical security, or attacks requiring compromise of a host's or guest's own device or account credentials outside of Citiviser's own systems.

## Reporting a Vulnerability

Email **citiviser@gmail.com** with:
- A clear description of the vulnerability and its potential impact
- Steps to reproduce (proof-of-concept code or a request/response example is ideal)
- Any relevant screenshots or logs

Please **do not**:
- Access, modify, or delete another user's data beyond what's minimally necessary to demonstrate the issue
- Perform testing that could degrade service for real guests or hosts (e.g., load testing, submitting real-looking bookings against live venues)
- Publicly disclose the issue before it's been addressed

## What to Expect

This is currently a solo-founder operation, not a company with a dedicated security team — response times will be as fast as reasonably possible, but we won't pretend to commit to a formal SLA we can't actually staff. In practice: expect an acknowledgment within a few days, and to be kept informed as a fix is worked on. Once resolved, we're happy to credit you here (with your permission) if you'd like.

## Safe Harbor

Good-faith security research conducted in accordance with this policy — reporting privately, not accessing more data than necessary to prove an issue, not degrading service for others — will not result in legal action from us. This applies regardless of whether we ultimately agree the finding constitutes a vulnerability.

## A Note on This Codebase's History

Several real vulnerabilities have been found and fixed during active development, including (at various points) an unauthenticated host-quote gateway exposing guest contact details, an authorization check comparing against a field that no real record ever populated, and two real credential values that were briefly committed to this repository's history. None of these are hidden — see `docs/TRD.md` for the full, honest record of what's been found and fixed, and what's still open. If you find something not already listed there, we want to hear about it.

## Known Third-Party Advisory

As of 2026-09-29, the npm registry's newest Quill release is `2.0.3`, and GitHub advisory [GHSA-v3m3-f69x-jf25](https://github.com/advisories/GHSA-v3m3-f69x-jf25) lists that release as affected by an XSS issue in Quill's HTML-export feature. The `react-quill-new` wrapper is pinned to `3.7.0`; the application does not call Quill's HTML-export API directly. User-authored article HTML is sanitized server-side before storage and sanitized again before public rendering, and author submissions remain private until human review. These controls reduce exposure but do **not** make the vulnerable upstream dependency patched. Recheck the advisory and upgrade Quill when a fixed release is available.

## Crypto Inventory and Post-Quantum Posture

Checked on 2026-12-12 against the live deployment.

**Measured:** `https://citiviser.vercel.app` terminates TLS 1.3 with the hybrid group
`X25519MLKEM768` (ML-KEM-768 + X25519) by default. A Node client that asks for the
default curve set gets that group, not plain X25519. This means the key exchange on
every HTTPS connection already resists a future quantum computer. Vercel owns and
updates that endpoint; we do not configure it.

**What this application does itself:**

| Use | Primitive | Quantum risk |
| --- | --- | --- |
| Session and ID tokens | Signed and verified by Supabase Auth (JWT, asymmetric key set) | Signature forgery needs the private key; the algorithm is Supabase's to rotate |
| Cloudinary upload parameters | HMAC-SHA256 (when signing is enabled) | Grover only: 256-bit key keeps 128-bit strength |
| Rate-limit keys, log IPs | SHA-256 digest, one way | Preimage search stays infeasible |
| Password storage | Supabase Auth (bcrypt family, server side) | Not exposed to us |

**No application code performs RSA, ECDSA, ECDH or any other public-key
operation.** There is therefore no in-code key exchange or signature that a
lattice-based replacement could swap in. Adding ML-KEM or ML-DSA to this codebase
would create a second, weaker key exchange next to the one TLS already provides.

The rule from this date: keep public-key work in the transport and in the identity
provider. Do not add a hand-rolled post-quantum layer to application code.

**Open items:**

- Supabase's TLS endpoint and JWT signing keys are managed by Supabase. The site
  URL and redirect allowlist are set by us; the TLS group is not.
- Data written at rest is encrypted by Supabase and by the Postgres provider. We
  cannot inspect their key exchange.
- If a future feature must encrypt stored PII with a key that we hold, use
  ML-KEM-768 for key wrapping and AES-256-GCM for the payload, and record the
  reason in this section before that code is merged.

## Dependency Audit Snapshot (2026-12-12)

`npm audit --omit=dev` after the fix in this review: **4 moderate, 0 high, 0
critical**.

- Fixed: `dompurify` was at a version exposed to the `SAFE_FOR_TEMPLATES`
  re-parse bypass (high). The sanitizer is now `dompurify@3.5.1`. Every sanitized
  render path shares that one copy.
- Open: `css-what` (moderate, via `cheerio` → `css-select` → `cheerio-select`).
  A deeply nested selector can exhaust the stack. The only consumer is the
  paused venue scraper (`/api/scraper/fuel-pump` returns 503 and parses nothing),
  so there is no reachable path today. The fix needs a breaking `cheerio`
  downgrade, so it is deferred with the scraper instead of forced.
