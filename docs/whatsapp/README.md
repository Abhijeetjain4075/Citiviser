# Citiviser WhatsApp integration — zero-spend MVP

## Current implementation boundary

- Webhook verification uses Meta's `hub.verify_token` challenge and HMAC SHA-256 request signature.
- Inbound text, button, and interactive-list messages are inserted idempotently by WhatsApp message ID.
- The inbox table is intended for server-side service-role access only; RLS is enabled and browser roles are explicitly revoked.
- The endpoint does **not** call an LLM, send a WhatsApp reply, create a booking, collect payment, or contact a host.
- Duplicate webhook deliveries are ignored by the unique WhatsApp message ID.
- Non-text media is not persisted by this first slice.

This intentionally keeps runtime spend at zero until an owner explicitly approves paid or usage-metered services. The webhook route itself does not send outbound messages.

## Required environment variables

Set only after the Meta app is created and approved:

- `META_APP_SECRET` — Meta app secret used to validate webhook signatures.
- `WHATSAPP_VERIFY_TOKEN` — a long random value chosen by Citiviser and entered in Meta webhook configuration.
- Existing `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` — already used by the server-side Supabase helper.

Never expose any of these values to client-side code or commit them to Git.

## Manual setup sequence (not performed)

1. Review and apply `docs/whatsapp/001_inbox.sql` to the Citiviser Supabase project.
2. Add the two WhatsApp secrets to a non-production test environment first.
3. Configure the Meta webhook callback as `https://<Citiviser-host>/api/webhooks/whatsapp` and subscribe to `messages`.
4. Verify challenge and signature handling with Meta's test number.
5. Confirm duplicate delivery, invalid signature, oversized payload, and database-failure behavior.
6. Only after a separate approval, evaluate AI drafting. Do not enable automatic replies in the zero-spend configuration.

## Strict zero-cost policy

Meta's test number can be used for development without sending production traffic. Production WhatsApp pricing is controlled by Meta and can change; the integration cannot guarantee unlimited free production messaging. If any production message, template, phone-number registration, AI inference, hosting tier, or third-party tool introduces a charge, leave that capability disabled until explicitly approved.

## Known Citiviser data-quality gate

The live project audit found 89 published listings without an owner UID and zero verified listings. Therefore the WhatsApp agent must not make host-specific claims, assert verification, promise availability, or initiate booking/payment actions until listing ownership and verification data are reconciled. This MVP only receives messages and stores them for review.
