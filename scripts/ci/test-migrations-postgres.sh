#!/usr/bin/env bash
set -Eeuo pipefail

: "${DATABASE_URL:?DATABASE_URL must point to a disposable PostgreSQL database}"
PSQL=(psql "$DATABASE_URL" --no-psqlrc --set ON_ERROR_STOP=1)

apply_migration() {
  local version="$1"
  local matches=(db/migrations/"$version"_*.sql)
  if [[ ${#matches[@]} -ne 1 || ! -f "${matches[0]}" ]]; then
    printf 'Expected exactly one migration matching %s; found %s\n' "$version" "${#matches[@]}" >&2
    exit 1
  fi
  printf '\n==> Applying %s\n' "${matches[0]}"
  "${PSQL[@]}" --file "${matches[0]}"
}

printf '==> Bootstrap Supabase Auth compatibility surface in disposable PostgreSQL\n'
"${PSQL[@]}" <<'SQL'
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END
$roles$;

-- CI contract stub for the Supabase Storage bucket metadata API. Production
-- migrations create buckets through storage.buckets; object bytes remain in
-- the Storage service and are never simulated in this SQL harness.
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $function$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$function$;

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS jsonb
LANGUAGE sql
STABLE
AS $function$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$function$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.jwt() TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
SQL

# Apply the original migration history first. Every destructive statement runs
# only inside this newly created, disposable GitHub Actions database.
for version in 0000 0001 0002 0003 0004 0005 0006; do
  apply_migration "$version"
done

printf '\n==> Reproduce the known unsafe grants that 0007 must remove\n'
"${PSQL[@]}" <<'SQL'
GRANT ALL PRIVILEGES ON TABLE public.users, public.venues TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.users, public.venues TO anon, authenticated;
DO $precondition$
BEGIN
  IF NOT has_table_privilege('anon', 'public.users', 'UPDATE')
     OR NOT has_table_privilege('authenticated', 'public.venues', 'SELECT') THEN
    RAISE EXCEPTION 'Test fixture did not reproduce the known unsafe client grants';
  END IF;
END
$precondition$;
SQL

apply_migration 0007

printf '\n==> Verify client data grants removed while server role retains required access\n'
"${PSQL[@]}" <<'SQL'
DO $security_contract$
DECLARE
  client_role text;
  target_table text;
  privilege_name text;
BEGIN
  FOREACH client_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH target_table IN ARRAY ARRAY['public.users', 'public.venues'] LOOP
      FOREACH privilege_name IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] LOOP
        IF has_table_privilege(client_role, target_table, privilege_name) THEN
          RAISE EXCEPTION 'Client privilege survived migration: role %, privilege %, table %', client_role, privilege_name, target_table;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
  IF NOT has_table_privilege('service_role', 'public.users', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.venues', 'UPDATE') THEN
    RAISE EXCEPTION 'Server service_role privileges were unexpectedly revoked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='users'
      AND policyname='users_deny_direct_data_api' AND permissive='RESTRICTIVE'
  ) OR NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='venues'
      AND policyname='venues_deny_direct_data_api' AND permissive='RESTRICTIVE'
  ) THEN
    RAISE EXCEPTION 'Restrictive deny policies not installed by 0007';
  END IF;
END
$security_contract$;
SQL

printf '\n==> Seed deterministic editorial fixtures before 0008/0009\n'
"${PSQL[@]}" <<'SQL'
INSERT INTO public.blogs (id, slug, title, body, status, category, published_at)
VALUES
  ('ci-png-fixture', 'citiviser-png-transition-advisory', 'PNG Claim Fixture',
   'Eco Safe badge offers enhanced visibility and increasing booking opportunities.', 'published', 'Platform Updates', now()),
  ('ci-hidden-gems-fixture', 'ahmedabads-hidden-gems', 'Ahmedabad Hidden Gems',
   'A harmless fixture for the SEO title update.', 'published', 'Venue Guide', now()),
  ('ci-cta-jodhpur', 'jodhpur-rooftop-venues-monsoon-39lj', 'Jodhpur Rooftop CTA',
   'Browse?category=Rooftop%20Venue', 'published', 'Venue Guide', now()),
  ('ci-cta-patna', 'farmhouse-in-patna-during-monsoon-s1pi', 'Patna Farmhouse CTA',
   'Browse event venues and stays before booking.', 'published', 'Venue Guide', now()),
  ('ci-cta-bhopal', 'premium-resort-bhopal-summer-2ls4', 'Bhopal Resort CTA',
   'Browse?category=Premium%20Resort', 'published', 'Travel & Stays', now()),
  ('ci-cta-varanasi', 'varanasi-conference-rooms-summer-huw3', 'Varanasi Conference CTA',
   'Browse event venues before requesting a quote.', 'published', 'Venue Guide', now()),
  ('ci-cta-vadodara', 'vadodara-summer-banquet-halls-2ov5', 'Vadodara Banquet CTA',
   'Browse event venues before requesting a quote.', 'published', 'Venue Guide', now()),
  ('ci-copy-markdown', 'ci-direct-payment-markdown-fixture', 'Direct Payment Markdown Fixture',
   'AI-verified fraud protection; AI-verified inventory; verified inventory; verified venues; secure, direct 20% UPI advance payments; secure UPI advance payments; secure UPI payments; secure transactions; payment is secure; booking is secure; secure booking. UPI advance payment.',
   'published', 'Platform Updates', now()),
  ('ci-copy-html', 'ci-direct-payment-html-fixture', 'Direct Payment HTML Fixture',
   '<p>Payment is secure; secure UPI payments. UPI advance payment.</p>',
   'published', 'Platform Updates', now()),
  ('ci-copy-entity', 'ci-direct-payment-entity-fixture', 'Direct Payment Entity Fixture',
   '<p>AI-verified&nbsp;fraud protection; secure&nbsp;UPI payments; secure&nbsp;payment options; verified&nbsp;venues; payment&nbsp;is secure. UPI advance payment.</p>',
   'published', 'Platform Updates', now()),
  ('ci-copy-markdown-inline-html', 'ci-direct-payment-markdown-inline-html-fixture', 'Markdown with Inline HTML Fixture',
   '# Markdown article: this contains a literal <span>HTML example</span> in its explanation. AI-verified fraud protection. UPI advance payment.',
   'published', 'Platform Updates', now());
SQL

apply_migration 0008
apply_migration 0009
apply_migration 0010

printf '\n==> Reproduce Supabase default Data API grants on all public objects\n'
"${PSQL[@]}" <<'SQL'
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

DO $overgrant_fixture$
BEGIN
  IF NOT has_table_privilege('anon', 'public.audit_log', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.bookings', 'DELETE') THEN
    RAISE EXCEPTION 'Test fixture failed to reproduce broad Supabase Data API grants';
  END IF;
  IF NOT has_any_column_privilege('anon', 'public.audit_log', 'UPDATE') THEN
    RAISE EXCEPTION 'Test fixture failed to reproduce table/column grants';
  END IF;
END
$overgrant_fixture$;
SQL

apply_migration 0011

printf '\n==> Reproduce the production baseline: legacy initial foreign keys are absent\n'
"${PSQL[@]}" <<'SQL'
ALTER TABLE public.venue_reviews DROP CONSTRAINT IF EXISTS venue_reviews_venue_id_venues_id_fk;
ALTER TABLE public.venue_reviews DROP CONSTRAINT IF EXISTS venue_reviews_author_uid_users_id_fk;
ALTER TABLE public.venues DROP CONSTRAINT IF EXISTS venues_owner_uid_users_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_venue_id_venues_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_lead_id_leads_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_owner_uid_users_id_fk;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_guest_uid_users_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_venue_id_venues_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_owner_uid_users_id_fk;
ALTER TABLE public.leads DROP CONSTRAINT IF EXISTS leads_guest_uid_users_id_fk;
ALTER TABLE public.blogs DROP CONSTRAINT IF EXISTS blogs_verified_by_users_id_fk;
ALTER TABLE public.blogs DROP CONSTRAINT IF EXISTS blogs_author_uid_users_id_fk;
ALTER TABLE public.error_logs DROP CONSTRAINT IF EXISTS error_logs_user_id_users_id_fk;
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_uid_users_id_fk;

-- The production baseline also lacks the child-key indexes generated by the
-- original Drizzle migration; drop those fixture indexes so 0012 must build
-- and validate its own supporting access paths.
DROP INDEX IF EXISTS public.venue_reviews_venue_idx;
DROP INDEX IF EXISTS public.venue_reviews_author_idx;
DROP INDEX IF EXISTS public.bookings_lead_idx;

-- Model the four real production error_logs.user_id orphan references before
-- 0012. They must be retained unchanged; no email/UID guessing is permitted.
INSERT INTO public.error_logs (id, message, user_id)
VALUES
  ('ci-fk-unmapped-error-log-1', 'legacy identity fixture 1', 'legacy-unmapped-user-id-1'),
  ('ci-fk-unmapped-error-log-2', 'legacy identity fixture 2', 'legacy-unmapped-user-id-2'),
  ('ci-fk-unmapped-error-log-3', 'legacy identity fixture 3', 'legacy-unmapped-user-id-3'),
  ('ci-fk-unmapped-error-log-4', 'legacy identity fixture 4', 'legacy-unmapped-user-id-4');
SQL

printf '\n==> Prove migration 0012 fails closed on a newly introduced orphan\n'
"${PSQL[@]}" <<'SQL'
INSERT INTO public.users (id, name, email, role)
VALUES ('ci-fk-preflight-user', 'Preflight Fixture', 'ci-fk-preflight@example.test', 'customer');
INSERT INTO public.notifications (id, uid, type, title, message, venue_id)
VALUES ('ci-fk-preflight-orphan', 'ci-fk-preflight-user', 'general',
        'Preflight orphan', 'Preflight orphan', 'ci-fk-missing-venue');
SQL
set +e
preflight_output="$("${PSQL[@]}" --file db/migrations/0012_restore_relational_integrity_constraints.sql 2>&1)"
preflight_status=$?
set -e
if [[ "$preflight_status" -eq 0 ]] || ! grep -Fq '0012 preflight refused: notifications.venue_id has 1 orphan rows' <<<"$preflight_output"; then
  printf '%s\n' "$preflight_output" >&2
  printf 'Migration 0012 did not fail closed on an orphaned notification venue reference\n' >&2
  exit 1
fi
printf '%s\n' 'Migration 0012 correctly refused the orphan before any DDL.'
"${PSQL[@]}" <<'SQL'
DELETE FROM public.notifications WHERE id = 'ci-fk-preflight-orphan';
DELETE FROM public.users WHERE id = 'ci-fk-preflight-user';
DO $assert_failed_preflight_left_no_indexes$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN (
        'venue_reviews_venue_idx','venue_reviews_author_idx','bookings_lead_idx',
        'blogs_verified_by_idx','blogs_author_uid_idx','notifications_venue_id_idx',
        'notifications_booking_id_idx','utr_ledger_booking_id_idx',
        'utr_ledger_lead_id_idx','utr_ledger_guest_uid_idx'
      )
  ) THEN
    RAISE EXCEPTION 'Failed 0012 preflight created an index before aborting';
  END IF;
END
$assert_failed_preflight_left_no_indexes$;
SQL

apply_migration 0012
apply_migration 0012

printf '\n==> Verify future public objects are not automatically exposed to Data API roles\n'
"${PSQL[@]}" <<'SQL'
DO $future_object_contract$
BEGIN
  EXECUTE 'CREATE TABLE public.ci_future_privilege_probe (id integer)';
  IF has_table_privilege('anon', 'public.ci_future_privilege_probe', 'SELECT')
     OR has_table_privilege('authenticated', 'public.ci_future_privilege_probe', 'INSERT') THEN
    RAISE EXCEPTION 'New public table inherited a direct Data API grant';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.ci_future_privilege_probe', 'SELECT') THEN
    RAISE EXCEPTION 'New public table lost trusted service_role access';
  END IF;
  EXECUTE 'DROP TABLE public.ci_future_privilege_probe';

  EXECUTE 'CREATE SEQUENCE public.ci_future_privilege_probe_seq';
  IF has_sequence_privilege('anon', 'public.ci_future_privilege_probe_seq', 'USAGE')
     OR has_sequence_privilege('authenticated', 'public.ci_future_privilege_probe_seq', 'UPDATE') THEN
    RAISE EXCEPTION 'New public sequence inherited a direct Data API grant';
  END IF;
  IF NOT has_sequence_privilege('service_role', 'public.ci_future_privilege_probe_seq', 'USAGE') THEN
    RAISE EXCEPTION 'New public sequence lost trusted service_role access';
  END IF;
  EXECUTE 'DROP SEQUENCE public.ci_future_privilege_probe_seq';

  EXECUTE 'CREATE FUNCTION public.ci_future_privilege_probe_fn() RETURNS integer LANGUAGE sql AS $$ SELECT 1 $$';
  IF has_function_privilege('anon', 'public.ci_future_privilege_probe_fn()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.ci_future_privilege_probe_fn()', 'EXECUTE') THEN
    RAISE EXCEPTION 'New public function inherited a direct Data API EXECUTE grant';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.ci_future_privilege_probe_fn()', 'EXECUTE') THEN
    RAISE EXCEPTION 'New public function lost trusted service_role access';
  END IF;
  EXECUTE 'DROP FUNCTION public.ci_future_privilege_probe_fn()';
END
$future_object_contract$;
SQL

printf '\n==> Assert editorial changes, preservation, canonical links and disclosure postconditions\n'
"${PSQL[@]}" <<'SQL'
DO $editorial_contract$
DECLARE
  png_status text;
  png_body text;
  rooftop_body text;
  resort_body text;
  markdown_body text;
  html_body text;
  seo_title text;
BEGIN
  SELECT status::text, body INTO png_status, png_body
    FROM public.blogs WHERE slug='citiviser-png-transition-advisory';
  IF png_status <> 'pending' OR png_body IS NULL THEN
    RAISE EXCEPTION '0008 should unpublish the known unsupported claim without deleting the article';
  END IF;

  SELECT body INTO rooftop_body FROM public.blogs WHERE slug='jodhpur-rooftop-venues-monsoon-39lj';
  IF rooftop_body NOT ILIKE '%category=Rooftop%' OR rooftop_body ILIKE '%category=Rooftop%20Venue%' THEN
    RAISE EXCEPTION '0008 did not canonicalize the rooftop CTA category';
  END IF;
  SELECT body INTO resort_body FROM public.blogs WHERE slug='premium-resort-bhopal-summer-2ls4';
  IF resort_body NOT ILIKE '%category=Resort%' OR resort_body ILIKE '%category=Premium%20Resort%' THEN
    RAISE EXCEPTION '0008 did not canonicalize the resort CTA category';
  END IF;

  SELECT b.seo_title INTO seo_title FROM public.blogs AS b WHERE b.slug='ahmedabads-hidden-gems';
  IF seo_title IS DISTINCT FROM 'Ahmedabad Hidden Gems: Local Event Venues | Citiviser' THEN
    RAISE EXCEPTION '0008 did not set the expected distinct SEO title';
  END IF;

  SELECT body INTO markdown_body FROM public.blogs WHERE slug='ci-direct-payment-markdown-fixture';
  IF markdown_body NOT ILIKE '%Payment and booking clarification%'
     OR markdown_body NOT ILIKE '%paid directly to the venue host%'
     OR markdown_body ~* 'AI-verified fraud protection|AI-verified inventory|verified inventory|verified venues|secure UPI|secure transaction|payment is secure|booking is secure|secure booking' THEN
    RAISE EXCEPTION '0009 failed to rewrite markdown fixture claims and append transparent direct-payment terms';
  END IF;

  SELECT body INTO html_body FROM public.blogs WHERE slug='ci-direct-payment-html-fixture';
  IF html_body NOT ILIKE '%<h3>Payment and booking clarification</h3>%'
     OR html_body NOT ILIKE '%paid directly to the venue host%'
     OR html_body ~* 'secure UPI|payment is secure' THEN
    RAISE EXCEPTION '0009 failed to rewrite HTML fixture claims and append transparent direct-payment terms';
  END IF;
  SELECT body INTO html_body FROM public.blogs WHERE slug='ci-direct-payment-entity-fixture';
  IF regexp_replace(html_body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') !~* 'Payment and booking clarification'
     OR regexp_replace(html_body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') !~* 'paid directly to the venue host'
     OR regexp_replace(html_body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ~* 'AI-verified fraud protection|secure UPI|secure payment|verified venues|payment is secure' THEN
    RAISE EXCEPTION '0009 failed to rewrite entity-separated HTML claims and append transparent direct-payment terms';
  END IF;

  SELECT body INTO markdown_body FROM public.blogs WHERE slug='ci-direct-payment-markdown-inline-html-fixture';
  IF markdown_body NOT ILIKE '%### Payment and booking clarification%'
     OR markdown_body NOT ILIKE '%paid directly to the venue host%'
     OR markdown_body ILIKE '%<h3>Payment and booking clarification</h3>%' THEN
    RAISE EXCEPTION '0009 must keep Markdown disclosure syntax when HTML appears only after the first Markdown token';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM citiviser_remediation_20261029.blogs_before_editorial_20261029
     WHERE blog_id = 'ci-copy-entity'
       AND row_data->>'status' = 'published'
       AND row_data->>'body' ILIKE '%AI-verified&nbsp;fraud protection%'
  ) THEN
    RAISE EXCEPTION '0008 did not preserve the original HTML-entity article content in the private rollback snapshot';
  END IF;
  IF has_schema_privilege('anon', 'citiviser_remediation_20261029', 'USAGE')
     OR has_schema_privilege('authenticated', 'citiviser_remediation_20261029', 'USAGE')
     OR has_table_privilege('service_role', 'citiviser_remediation_20261029.blogs_before_editorial_20261029', 'SELECT') THEN
    RAISE EXCEPTION 'Editorial rollback snapshot is accessible to client or service-role sessions';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.blogs
    WHERE slug IN ('farmhouse-in-patna-during-monsoon-s1pi',
                   'premium-resort-bhopal-summer-2ls4',
                   'varanasi-conference-rooms-summer-huw3',
                   'vadodara-summer-banquet-halls-2ov5')
      AND status <> 'published'
  ) THEN
    RAISE EXCEPTION 'A CTA fixture was unexpectedly unpublished or deleted';
  END IF;
END
$editorial_contract$;
SQL

printf '\n==> Seed stay/event fixtures and test database-enforced date and overlap rules\n'
"${PSQL[@]}" <<'SQL'
INSERT INTO public.users (id, name, email, role, is_host)
VALUES
  ('ci-stay-host', 'CI Stay Host', 'ci-stay-host@example.test', 'host', true),
  ('ci-stay-guest-1', 'CI Stay Guest One', 'ci-stay-guest-1@example.test', 'customer', false),
  ('ci-stay-guest-2', 'CI Stay Guest Two', 'ci-stay-guest-2@example.test', 'customer', false),
  ('ci-stay-guest-3', 'CI Stay Guest Three', 'ci-stay-guest-3@example.test', 'customer', false);

INSERT INTO public.venues (id, listing_type, property_name, property_type, slug, price, owner_uid, status)
VALUES
  ('ci-stay-venue', 'Stay', 'CI Test Stay', 'Homestay', 'ci-test-stay', 1000, 'ci-stay-host', 'published'),
  ('ci-event-venue', 'Venue', 'CI Test Event Venue', 'Banquet Hall', 'ci-test-event-venue', 1000, 'ci-stay-host', 'published'),
  ('ci-stay-race-venue', 'Stay', 'CI Test Stay Race', 'Homestay', 'ci-test-stay-race', 1000, 'ci-stay-host', 'published'),
  ('ci-lead-guard-venue', 'Venue', 'CI Lead Guard Venue', 'Banquet Hall', 'ci-lead-guard-venue', 1000, 'ci-stay-host', 'published');

INSERT INTO public.leads
  (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
   event_date, checkout_date, guest_count, event_type, status)
VALUES
  ('ci-stay-lead-1','ci-stay-venue','ci-stay-host','ci-stay-guest-1',
   'CI Stay Guest One','ci-stay-guest-1@example.test','9876543210',
   '2027-01-10','2027-01-13',2,'Leisure','new'),
  ('ci-lead-guard','ci-lead-guard-venue','ci-stay-host','ci-stay-guest-2',
   'CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
   '2027-01-20',NULL,2,'Wedding','new');

DO $active_lead_type_guard$
BEGIN
  BEGIN
    UPDATE public.venues SET listing_type='Stay' WHERE id='ci-lead-guard-venue';
    RAISE EXCEPTION 'Expected listing type change to be rejected while an active lead exists';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$active_lead_type_guard$;

DO $invalid_stay_lead$
BEGIN
  BEGIN
    INSERT INTO public.leads
      (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
       event_date, guest_count, event_type, status)
    VALUES
      ('ci-stay-lead-invalid','ci-stay-venue','ci-stay-host','ci-stay-guest-2',
       'CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
       '2027-01-10',2,'Leisure','new');
    RAISE EXCEPTION 'Expected a stay lead without checkout_date to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  BEGIN
    INSERT INTO public.leads
      (id, venue_id, owner_uid, guest_uid, guest_name, guest_email, guest_phone,
       event_date, checkout_date, guest_count, event_type, status)
    VALUES
      ('ci-stay-lead-invalid-range','ci-stay-venue','ci-stay-host','ci-stay-guest-2',
       'CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
       '2027-01-10','2027-01-10',2,'Leisure','new');
    RAISE EXCEPTION 'Expected same-day check-in/check-out to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$invalid_stay_lead$;

INSERT INTO public.bookings
  (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
   guest_uid, guest_name, guest_email, guest_phone,
   event_date, checkout_date, time_slot, guest_count, event_type,
   total_amount, advance_amount, balance_amount, status)
VALUES
  ('ci-stay-booking-1','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-1','CI Stay Guest One','ci-stay-guest-1@example.test','9876543210',
   '2027-01-10','2027-01-13','TBD',2,'Leisure',3000,600,2400,'slot_locked'),
  ('ci-stay-booking-adjacent','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-2','CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
   '2027-01-13','2027-01-15','TBD',2,'Leisure',2000,400,1600,'slot_locked'),
  ('ci-stay-booking-before','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-3','CI Stay Guest Three','ci-stay-guest-3@example.test','9876543212',
   '2027-01-08','2027-01-10','TBD',2,'Leisure',2000,400,1600,'slot_locked');

DO $overlap_test$
BEGIN
  BEGIN
    INSERT INTO public.bookings
      (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
       guest_uid, guest_name, guest_email, guest_phone,
       event_date, checkout_date, time_slot, guest_count, event_type,
       total_amount, advance_amount, balance_amount, status)
    VALUES
      ('ci-stay-booking-overlap','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
       'ci-stay-guest-2','CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
       '2027-01-12','2027-01-14','TBD',2,'Leisure',2000,400,1600,'slot_locked');
    RAISE EXCEPTION 'Expected overlapping stay booking to be rejected';
  EXCEPTION WHEN exclusion_violation THEN
    NULL;
  END;
END
$overlap_test$;

DO $invalid_event_checkout$
BEGIN
  BEGIN
    INSERT INTO public.bookings
      (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
       guest_uid, guest_name, guest_email, guest_phone,
       event_date, checkout_date, time_slot, guest_count, event_type,
       total_amount, advance_amount, balance_amount, status)
    VALUES
      ('ci-event-booking-invalid','ci-event-venue','CI Test Event Venue','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
       'ci-stay-guest-2','CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
       '2027-01-20','2027-01-21','18:00',50,'Wedding',10000,2000,8000,'slot_locked');
    RAISE EXCEPTION 'Expected event booking checkout_date to be rejected';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$invalid_event_checkout$;

DO $assert_stay_invariants$
BEGIN
  IF (SELECT count(*) FROM public.bookings WHERE venue_id='ci-stay-venue' AND deleted_at IS NULL) <> 3 THEN
    RAISE EXCEPTION 'Stay integration test should persist exactly three non-overlapping bookings';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id='ci-stay-booking-overlap') THEN
    RAISE EXCEPTION 'Overlapping stay fixture unexpectedly persisted';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE id='ci-event-booking-invalid') THEN
    RAISE EXCEPTION 'Invalid event checkout fixture unexpectedly persisted';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.bookings
     WHERE venue_id='ci-stay-venue' AND listing_type <> 'Stay'
  ) THEN
    RAISE EXCEPTION 'Booking listing type was not derived from its venue';
  END IF;
END
$assert_stay_invariants$;
SQL

printf '\n==> Verify foreign-key deletion semantics and payment-evidence retention\n'
"${PSQL[@]}" --file scripts/ci/test-foreign-key-actions.sql

printf '\n==> Verify concurrent overlapping stay inserts serialize at the database boundary\n'
parallel_tmp="$(mktemp -d)"
stay_insert_a="INSERT INTO public.bookings
  (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
   guest_uid, guest_name, guest_email, guest_phone,
   event_date, checkout_date, time_slot, guest_count, event_type,
   total_amount, advance_amount, balance_amount, status)
VALUES
  ('ci-stay-concurrent-a','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-2','CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
   '2027-02-01','2027-02-04','TBD',2,'Leisure',3000,600,2400,'slot_locked');"

stay_insert_b="INSERT INTO public.bookings
  (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
   guest_uid, guest_name, guest_email, guest_phone,
   event_date, checkout_date, time_slot, guest_count, event_type,
   total_amount, advance_amount, balance_amount, status)
VALUES
  ('ci-stay-concurrent-b','ci-stay-venue','CI Test Stay','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-3','CI Stay Guest Three','ci-stay-guest-3@example.test','9876543212',
   '2027-02-02','2027-02-05','TBD',2,'Leisure',3000,600,2400,'slot_locked');"

${PSQL[@]} --command "BEGIN; $stay_insert_a SELECT pg_sleep(1.5); COMMIT;" >"$parallel_tmp/first.log" 2>&1 &
first_pid=$!
sleep 0.25
set +e
${PSQL[@]} --command "$stay_insert_b" >"$parallel_tmp/second.log" 2>&1
second_status=$?
set -e
wait "$first_pid"
if [[ "$second_status" -eq 0 ]] || ! grep -Fq 'Stay dates overlap an active booking for this venue' "$parallel_tmp/second.log"; then
  cat "$parallel_tmp/first.log" >&2
  cat "$parallel_tmp/second.log" >&2
  rm -rf "$parallel_tmp"
  printf 'Concurrent stay overlap was not rejected by the database trigger\n' >&2
  exit 1
fi
rm -rf "$parallel_tmp"

printf '\n==> Verify booking creation serializes against listing-type changes\n'
parallel_tmp="$(mktemp -d)"
race_insert="INSERT INTO public.bookings
  (id, venue_id, venue_name, owner_uid, owner_email, host_upi_id,
   guest_uid, guest_name, guest_email, guest_phone,
   event_date, checkout_date, time_slot, guest_count, event_type,
   total_amount, advance_amount, balance_amount, status)
VALUES
  ('ci-stay-race-booking','ci-stay-race-venue','CI Test Stay Race','ci-stay-host','ci-stay-host@example.test','ci-stay-host@upi',
   'ci-stay-guest-2','CI Stay Guest Two','ci-stay-guest-2@example.test','9876543211',
   '2027-03-01','2027-03-04','TBD',2,'Leisure',3000,600,2400,'slot_locked');"

${PSQL[@]} --command "BEGIN; SELECT id FROM public.venues WHERE id='ci-stay-race-venue' FOR SHARE; $race_insert SELECT pg_sleep(1.5); COMMIT;" >"$parallel_tmp/first.log" 2>&1 &
first_pid=$!
sleep 0.25
set +e
${PSQL[@]} --command "UPDATE public.venues SET listing_type='Venue' WHERE id='ci-stay-race-venue';" >"$parallel_tmp/second.log" 2>&1
second_status=$?
wait "$first_pid"
first_status=$?
set -e
if [[ "$first_status" -ne 0 || "$second_status" -eq 0 ]] || ! grep -Fq 'Listing type cannot change while an active inquiry or booking exists' "$parallel_tmp/second.log"; then
  cat "$parallel_tmp/first.log" >&2
  cat "$parallel_tmp/second.log" >&2
  rm -rf "$parallel_tmp"
  printf 'Concurrent listing-type change was not serialized against booking creation\n' >&2
  exit 1
fi
rm -rf "$parallel_tmp"

printf '\n==> Apply publication-authority constraint and test future-write enforcement\n'
apply_migration 0013
"${PSQL[@]}" <<'SQL'
-- Existing historical rows remain visible to remediation; new publication must
-- carry both verified host authority and a non-null host identity.
INSERT INTO public.venues
  (id, listing_type, property_name, property_type, slug, price, owner_uid, status, verified)
VALUES
  ('ci-publication-valid', 'Venue', 'CI Verified Venue', 'Banquet Hall',
   'ci-publication-valid', '1000', 'ci-stay-host', 'published', true),
  ('ci-publication-pending', 'Venue', 'CI Pending Venue', 'Banquet Hall',
   'ci-publication-pending', '1000', NULL, 'pending', false);

DO $publication_authority_contract$
BEGIN
  BEGIN
    INSERT INTO public.venues
      (id, listing_type, property_name, property_type, slug, price, owner_uid, status, verified)
    VALUES
      ('ci-publication-unverified', 'Venue', 'CI Unverified Venue', 'Banquet Hall',
       'ci-publication-unverified', '1000', 'ci-stay-host', 'published', false);
    RAISE EXCEPTION '0013 allowed a published venue without verified host authority';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.venues
      (id, listing_type, property_name, property_type, slug, price, owner_uid, status, verified)
    VALUES
      ('ci-publication-ownerless', 'Venue', 'CI Ownerless Venue', 'Banquet Hall',
       'ci-publication-ownerless', '1000', NULL, 'published', true);
    RAISE EXCEPTION '0013 allowed a published venue without a host owner';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  IF NOT EXISTS (
    SELECT 1 FROM public.venues
    WHERE id='ci-publication-valid'
      AND status='published' AND verified IS TRUE AND owner_uid='ci-stay-host'
  ) THEN
    RAISE EXCEPTION '0013 rejected a valid verified, host-owned published venue';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.venues
    WHERE id='ci-publication-pending'
      AND status='pending' AND verified IS FALSE AND owner_uid IS NULL
  ) THEN
    RAISE EXCEPTION '0013 must permit unclaimed or unverified records to remain pending';
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='venues_published_requires_verified_owner'
      AND conrelid='public.venues'::regclass
      AND (contype <> 'c' OR convalidated)
  ) THEN
    RAISE EXCEPTION '0013 must preserve the deliberate NOT VALID legacy-data posture';
  END IF;
END
$publication_authority_contract$;

DELETE FROM public.venues
WHERE id IN ('ci-publication-valid', 'ci-publication-pending');
SQL

printf '\\n==> Apply private host-authority evidence store and verify DB-level trust gates\\n'
apply_migration 0014
"${PSQL[@]}" <<'SQL'
DO $private_evidence_security$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets
    WHERE id='venue-authority-evidence'
      AND public IS FALSE
      AND file_size_limit=10485760
      AND allowed_mime_types = ARRAY['application/pdf','image/png','image/jpeg']::text[]
  ) THEN
    RAISE EXCEPTION '0014 did not provision the private, size/type-limited evidence bucket';
  END IF;

  IF has_schema_privilege('anon','citiviser_private','USAGE')
     OR has_schema_privilege('authenticated','citiviser_private','USAGE')
     OR has_table_privilege('anon','citiviser_private.venue_authority_evidence','SELECT')
     OR has_table_privilege('authenticated','citiviser_private.venue_authority_evidence','SELECT')
     OR has_table_privilege('service_role','citiviser_private.venue_authority_evidence','DELETE') THEN
    RAISE EXCEPTION 'Private authority evidence is exposed to client roles or deletable by the service role';
  END IF;

  IF NOT has_schema_privilege('service_role','citiviser_private','USAGE')
     OR NOT has_table_privilege('service_role','citiviser_private.venue_authority_evidence','SELECT')
     OR NOT has_table_privilege('service_role','citiviser_private.venue_authority_evidence','INSERT')
     OR NOT has_table_privilege('service_role','citiviser_private.venue_authority_evidence','UPDATE') THEN
    RAISE EXCEPTION 'Trusted service role lacks the required private evidence access';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='citiviser_private'
      AND c.relname='venue_authority_evidence'
      AND c.relrowsecurity IS TRUE
      AND c.relforcerowsecurity IS TRUE
  ) THEN
    RAISE EXCEPTION 'Private authority evidence table must have RLS enabled and forced';
  END IF;
END
$private_evidence_security$;

INSERT INTO public.venues
  (id, listing_type, property_name, property_type, slug, price, owner_uid, status, verified)
VALUES
  ('ci-authority-venue','Venue','CI Authority Venue','Banquet Hall',
   'ci-authority-venue','1000','ci-stay-host','pending',false);

DO $authority_requires_evidence$
BEGIN
  BEGIN
    UPDATE public.venues SET verified=true WHERE id='ci-authority-venue';
    RAISE EXCEPTION '0014 allowed a venue to become verified without a private evidence record';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  IF (SELECT verified FROM public.venues WHERE id='ci-authority-venue') IS TRUE THEN
    RAISE EXCEPTION 'Failed evidence check left the venue verified';
  END IF;
END
$authority_requires_evidence$;

INSERT INTO citiviser_private.venue_authority_uploads
  (id, venue_id, owner_uid, method, object_path, content_type, expected_size,
   created_by, status, expires_at)
VALUES
  ('ci-authority-upload','ci-authority-venue','ci-stay-host','official_website',
   'authority/ci-authority-venue/ci-authority-upload.pdf','application/pdf',5,
   'ci-stay-host','pending',now()+interval '1 hour');

-- This SQL fixture represents a server-side Storage object whose bytes
-- were downloaded, magic-byte checked and SHA-256 hashed by the application.
-- The disposable Postgres suite validates the metadata/state contract; it
-- does not pretend to emulate Supabase's Storage data plane.
UPDATE citiviser_private.venue_authority_uploads
SET status='completed', completed_at=now()
WHERE id='ci-authority-upload' AND status='pending';

INSERT INTO citiviser_private.venue_authority_evidence
  (id, upload_id, venue_id, owner_uid, method, object_path, content_type,
   file_size, sha256, created_by, status)
VALUES
  ('ci-authority-evidence','ci-authority-upload','ci-authority-venue','ci-stay-host',
   'official_website','authority/ci-authority-venue/ci-authority-upload.pdf',
   'application/pdf',5,repeat('a',64),'ci-stay-host','pending_review');

DO $pending_evidence_cannot_verify$
BEGIN
  BEGIN
    UPDATE public.venues SET verified=true WHERE id='ci-authority-venue';
    RAISE EXCEPTION '0014 allowed pending evidence to verify a venue';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  IF (SELECT verified FROM public.venues WHERE id='ci-authority-venue') IS TRUE THEN
    RAISE EXCEPTION 'Pending evidence left the venue verified';
  END IF;
END
$pending_evidence_cannot_verify$;

-- Review is a separate, explicit transition performed by an administrator.
DO $evidence_separation_of_duties$
BEGIN
  BEGIN
    UPDATE citiviser_private.venue_authority_evidence
       SET status='approved', reviewed_by='ci-stay-host', reviewed_at=now()
     WHERE id='ci-authority-evidence' AND status='pending_review';
    RAISE EXCEPTION '0014 allowed an uploader to approve their own evidence';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$evidence_separation_of_duties$;

UPDATE citiviser_private.venue_authority_evidence
SET status='approved', reviewed_by='ci-stay-guest-1', reviewed_at=now()
WHERE id='ci-authority-evidence' AND status='pending_review';

UPDATE public.venues SET verified=true WHERE id='ci-authority-venue';
UPDATE public.venues SET status='published' WHERE id='ci-authority-venue';

DO $authority_evidence_integrity$
BEGIN
  BEGIN
    UPDATE citiviser_private.venue_authority_evidence
       SET sha256=repeat('b',64)
     WHERE id='ci-authority-evidence';
    RAISE EXCEPTION '0014 allowed immutable evidence content/hash to be edited';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE public.venues SET owner_uid='ci-stay-guest-1'
     WHERE id='ci-authority-venue';
    RAISE EXCEPTION '0014 allowed venue ownership to transfer while evidence is active';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE citiviser_private.venue_authority_evidence
       SET status='rejected'
     WHERE id='ci-authority-evidence';
    RAISE EXCEPTION '0014 allowed an approved evidence review to be overwritten';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END
$authority_evidence_integrity$;

-- Revoke only after first delisting and unverifying the venue in the same
-- transaction, matching the application action ordering.
BEGIN;
UPDATE public.venues
   SET verified=false, status='inactive'
 WHERE id='ci-authority-venue';
UPDATE citiviser_private.venue_authority_evidence
   SET status='revoked', revoked_at=now(), revoked_by='ci-stay-host',
       revocation_reason='manual_recheck'
 WHERE id='ci-authority-evidence' AND status='approved';
COMMIT;

DO $revoked_evidence_fails_closed$
BEGIN
  BEGIN
    UPDATE public.venues SET verified=true WHERE id='ci-authority-venue';
    RAISE EXCEPTION '0014 allowed verification after its evidence had been revoked';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
  IF (SELECT verified FROM public.venues WHERE id='ci-authority-venue') IS TRUE
     OR (SELECT status::text FROM public.venues WHERE id='ci-authority-venue') <> 'inactive' THEN
    RAISE EXCEPTION 'Revoked evidence did not leave the venue unverified and delisted';
  END IF;
END
$revoked_evidence_fails_closed$;
SQL

${PSQL[@]} --command "SELECT 'Migration contract tests passed' AS result;"
