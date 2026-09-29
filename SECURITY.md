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

As of 2026-09-29, the npm registry's newest Quill release is `2.0.3`, and GitHub advisory [GHSA-v3m3-f69x-jf25](https://github.com/advisories/GHSA-v3m3-f69x-jf25) lists that release as affected by an XSS issue in Quill's HTML-export feature. The `react-quill-new` wrapper is pinned to `3.7.0`; the application does not call Quill's HTML-export API directly. User-authored article HTML is sanitized server-side before storage and sanitized again before public rendering, and author submissions remain private until human review. These controls reduce exposure but do **not** make the vulnerable upstream dependency patched. Recheck the advisory and upgrade Quill when a fixed release is available. Production dependency audit currently has no moderate-or-higher findings; this low-severity upstream item is tracked explicitly rather than suppressed.
