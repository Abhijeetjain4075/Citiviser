-- Citiviser WhatsApp inbox — apply manually only after reviewing this migration.
-- The webhook uses the Supabase service-role key server-side. Client roles receive no access.
create table if not exists public.whatsapp_inbox (
  id bigint generated always as identity primary key,
  wa_message_id text not null unique,
  from_phone text not null,
  message_type text not null default 'unknown',
  message_text text not null,
  provider_timestamp timestamptz,
  status text not null default 'needs_review'
    check (status in ('needs_review', 'reviewed', 'handled', 'opted_out', 'deleted')),
  received_at timestamptz not null default now()
);

create index if not exists whatsapp_inbox_received_at_idx
  on public.whatsapp_inbox (received_at desc);
create index if not exists whatsapp_inbox_from_phone_idx
  on public.whatsapp_inbox (from_phone);

alter table public.whatsapp_inbox enable row level security;
revoke all on table public.whatsapp_inbox from anon, authenticated;
grant all on table public.whatsapp_inbox to service_role;

comment on table public.whatsapp_inbox is
  'Inbound WhatsApp messages. Service-role server access only; no automatic AI reply or outbound messaging.';
