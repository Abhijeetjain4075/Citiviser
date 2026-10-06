-- 0006_rls_performance_and_explicit_denies
-- Cache auth helper evaluation per statement and make server-only tables'
-- deny-by-policy intent explicit for anon/authenticated clients.

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated
  USING ((select auth.uid())::text = uid);

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING ((select auth.uid())::text = uid)
  WITH CHECK ((select auth.uid())::text = uid);

DROP POLICY IF EXISTS "leads_select_party" ON public.leads;
CREATE POLICY "leads_select_party" ON public.leads
  FOR SELECT TO authenticated
  USING ((select auth.uid())::text = guest_uid OR (select auth.uid())::text = owner_uid);

DROP POLICY IF EXISTS "bookings_select_party" ON public.bookings;
CREATE POLICY "bookings_select_party" ON public.bookings
  FOR SELECT TO authenticated
  USING ((select auth.uid())::text = guest_uid OR (select auth.uid())::text = owner_uid);

DROP POLICY IF EXISTS "users_select_own_or_admin" ON public.users;
CREATE POLICY "users_select_own_or_admin" ON public.users
  FOR SELECT TO authenticated
  USING (
    (select auth.uid())::text = id
    OR (select auth.uid())::text = supabase_uid
    OR ((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin'
  );

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING ((select auth.uid())::text = id OR (select auth.uid())::text = supabase_uid)
  WITH CHECK ((select auth.uid())::text = id OR (select auth.uid())::text = supabase_uid);

DROP POLICY IF EXISTS "users_delete_admin" ON public.users;
CREATE POLICY "users_delete_admin" ON public.users
  FOR DELETE TO authenticated
  USING (((select auth.jwt()) -> 'app_metadata' ->> 'role') = 'admin');

DROP POLICY IF EXISTS "blogs_select_published" ON public.blogs;
CREATE POLICY "blogs_select_published" ON public.blogs
  FOR SELECT TO anon, authenticated
  USING (status = 'published' AND deleted_at IS NULL);

DROP POLICY IF EXISTS "venues_select_public" ON public.venues;
CREATE POLICY "venues_select_public" ON public.venues
  FOR SELECT TO anon, authenticated
  USING (deleted_at IS NULL AND (status = 'published' OR status = 'unclaimed'));

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'audit_log','error_logs','moderation_logs','pipeline_runs',
    'pipeline_saves','rate_limits','utr_ledger','venue_reviews'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'deny_client_access', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      'deny_client_access', t
    );
  END LOOP;
END $$;