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
   'published', 'Platform Updates', now());
SQL

apply_migration 0008
apply_migration 0009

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

SELECT 'Migration contract tests passed' AS result;
SQL
