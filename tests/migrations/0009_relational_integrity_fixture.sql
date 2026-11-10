-- Runs only in the disposable PostgreSQL 17 CI service database.
ALTER TABLE public.venues
  ADD COLUMN IF NOT EXISTS status text,
  ADD COLUMN IF NOT EXISTS verified boolean,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS venue_id text,
  ADD COLUMN IF NOT EXISTS owner_uid text,
  ADD COLUMN IF NOT EXISTS guest_uid text;

CREATE TABLE public.venue_reviews (
  id text PRIMARY KEY,
  venue_id text NOT NULL,
  author_uid text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.bookings (
  id text PRIMARY KEY,
  venue_id text NOT NULL,
  lead_id text,
  owner_uid text NOT NULL,
  guest_uid text NOT NULL
);

CREATE TABLE public.blogs (
  id text PRIMARY KEY,
  verified_by text,
  author_uid text,
  status text NOT NULL,
  body text NOT NULL,
  deleted_at timestamptz
);

CREATE TABLE public.notifications (
  id text PRIMARY KEY,
  uid text NOT NULL,
  venue_id text,
  booking_id text
);

CREATE TABLE public.utr_ledger (
  utr text PRIMARY KEY,
  booking_id text NOT NULL,
  lead_id text,
  guest_uid text NOT NULL
);

CREATE TABLE public.error_logs (
  id text PRIMARY KEY,
  user_id text
);

INSERT INTO public.users (id, role, is_admin, is_host, kyc_doc_url, supabase_uid)
VALUES
  ('u1', 'host', false, true, null, 'u1'),
  ('u2', 'customer', false, false, null, 'u2'),
  ('u3', 'customer', false, false, null, 'u3');

INSERT INTO public.venues (id, owner_uid, status, verified, deleted_at)
VALUES
  ('v1', 'u1', 'published', true, null),
  ('v2', 'u3', 'pending', false, null);

INSERT INTO public.leads (id, venue_id, owner_uid, guest_uid)
VALUES
  ('l1', 'v1', 'u1', 'u2'),
  ('l2', 'v2', 'u3', 'u3'),
  ('l3', 'v2', 'u3', 'u2');

INSERT INTO public.bookings (id, venue_id, lead_id, owner_uid, guest_uid)
VALUES
  ('b1', 'v1', 'l1', 'u1', 'u2'),
  ('b2', 'v1', 'l2', 'u1', 'u2'),
  ('b3', 'v1', null, 'u1', 'u2');

INSERT INTO public.venue_reviews (id, venue_id, author_uid)
VALUES
  ('r1', 'v1', 'u2'),
  ('r2', 'v2', 'u3'),
  ('r3', 'v2', 'u2');

INSERT INTO public.blogs (id, verified_by, author_uid, status, body, deleted_at)
VALUES
  ('p1', 'u1', 'u2', 'published', 'Test content', null),
  ('p2', 'u3', 'u3', 'draft', 'Test content', null);

INSERT INTO public.notifications (id, uid, venue_id, booking_id)
VALUES
  ('n1', 'u2', 'v1', 'b1'),
  ('n2', 'u2', 'v2', 'b2'),
  ('n3', 'u2', 'v1', 'b3'),
  ('n4', 'u3', 'v2', 'b2');

INSERT INTO public.utr_ledger (utr, booking_id, lead_id, guest_uid)
VALUES
  ('utr-one', 'b1', 'l1', 'u2'),
  ('utr-two', 'b2', 'l2', 'u2');

-- Preserve historical identity snapshots; current production data has three
-- error_logs.user_id values that do not resolve to canonical users.
INSERT INTO public.error_logs (id, user_id)
VALUES ('e1', 'legacy-user-not-present');


-- Existing sequence/function ACLs are also part of the Data API surface.
CREATE SEQUENCE public.postgrest_acl_probe_seq;
CREATE FUNCTION public.postgrest_acl_probe()
RETURNS integer
LANGUAGE sql
AS $$ SELECT 1 $$;

GRANT ALL ON SEQUENCE public.postgrest_acl_probe_seq TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.postgrest_acl_probe() TO PUBLIC, anon, authenticated, service_role;


-- Include materialized views with explicit column ACLs in the migration contract.
CREATE MATERIALIZED VIEW public.postgrest_acl_probe_mv AS
  SELECT 1::integer AS id;
GRANT SELECT (id) ON TABLE public.postgrest_acl_probe_mv TO anon, authenticated;
