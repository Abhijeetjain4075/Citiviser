-- Read-only Supabase identity crosswalk diagnostic.
-- Emits aggregate counts only. It never returns raw UIDs, emails, names,
-- phones, profile rows, Auth rows, or reference values.
-- Do not use candidate email matches as identity proof or as migration input.

WITH active_profiles AS (
  SELECT id, supabase_uid, firebase_uid, email, email_verified
  FROM public.users
  WHERE deleted_at IS NULL
),
auth_profile_matches AS (
  SELECT
    a.id,
    (SELECT count(*)::int
       FROM active_profiles p
      WHERE p.id = a.id::text) AS exact_profile_id_count,
    (SELECT count(*)::int
       FROM active_profiles p
      WHERE NULLIF(btrim(p.supabase_uid), '') = a.id::text) AS supabase_uid_profile_count,
    (SELECT count(*)::int
       FROM active_profiles p
      WHERE a.email IS NOT NULL
        AND lower(btrim(p.email)) = lower(btrim(a.email))) AS normalized_email_candidate_count,
    (a.email_confirmed_at IS NOT NULL) AS auth_email_confirmed
  FROM auth.users a
),
auth_summary AS (
  SELECT jsonb_build_object(
    'auth_user_count', count(*)::int,
    'auth_users_with_exactly_one_profile_id_match',
      count(*) FILTER (WHERE exact_profile_id_count = 1)::int,
    'auth_users_with_zero_supabase_uid_profile_matches',
      count(*) FILTER (WHERE supabase_uid_profile_count = 0)::int,
    'auth_users_with_one_supabase_uid_profile_match',
      count(*) FILTER (WHERE supabase_uid_profile_count = 1)::int,
    'auth_users_with_multiple_supabase_uid_profile_matches',
      count(*) FILTER (WHERE supabase_uid_profile_count > 1)::int,
    'auth_users_with_zero_email_candidates',
      count(*) FILTER (WHERE normalized_email_candidate_count = 0)::int,
    'auth_users_with_one_email_candidate',
      count(*) FILTER (WHERE normalized_email_candidate_count = 1)::int,
    'auth_users_with_multiple_email_candidates',
      count(*) FILTER (WHERE normalized_email_candidate_count > 1)::int,
    'email_confirmed_auth_users_with_one_email_candidate',
      count(*) FILTER (
        WHERE auth_email_confirmed AND normalized_email_candidate_count = 1
      )::int,
    'email_confirmed_auth_users_with_one_uid_match_and_one_email_candidate',
      count(*) FILTER (
        WHERE auth_email_confirmed
          AND supabase_uid_profile_count = 1
          AND normalized_email_candidate_count = 1
      )::int
  ) AS value
  FROM auth_profile_matches
),
supabase_uid_groups AS (
  SELECT btrim(supabase_uid) AS uid_value, count(*)::int AS profile_count
  FROM active_profiles
  WHERE NULLIF(btrim(supabase_uid), '') IS NOT NULL
  GROUP BY btrim(supabase_uid)
),
firebase_uid_groups AS (
  SELECT btrim(firebase_uid) AS uid_value, count(*)::int AS profile_count
  FROM active_profiles
  WHERE NULLIF(btrim(firebase_uid), '') IS NOT NULL
  GROUP BY btrim(firebase_uid)
),
normalized_email_groups AS (
  SELECT lower(btrim(email)) AS email_value, count(*)::int AS profile_count
  FROM active_profiles
  WHERE NULLIF(btrim(email), '') IS NOT NULL
  GROUP BY lower(btrim(email))
),
firebase_to_supabase_groups AS (
  SELECT
    btrim(firebase_uid) AS firebase_uid,
    count(DISTINCT NULLIF(btrim(supabase_uid), ''))::int AS supabase_uid_count
  FROM active_profiles
  WHERE NULLIF(btrim(firebase_uid), '') IS NOT NULL
  GROUP BY btrim(firebase_uid)
),
supabase_to_firebase_groups AS (
  SELECT
    btrim(supabase_uid) AS supabase_uid,
    count(DISTINCT NULLIF(btrim(firebase_uid), ''))::int AS firebase_uid_count
  FROM active_profiles
  WHERE NULLIF(btrim(supabase_uid), '') IS NOT NULL
  GROUP BY btrim(supabase_uid)
),
profile_summary AS (
  SELECT jsonb_build_object(
    'active_profile_rows', count(*)::int,
    'distinct_profile_ids', count(DISTINCT id)::int,
    'active_profiles_with_supabase_uid', count(*) FILTER (WHERE NULLIF(btrim(supabase_uid), '') IS NOT NULL)::int,
    'active_profiles_with_blank_supabase_uid', count(*) FILTER (WHERE supabase_uid IS NOT NULL AND btrim(supabase_uid) = '')::int,
    'distinct_supabase_uid_values', count(DISTINCT NULLIF(btrim(supabase_uid), ''))::int,
    'duplicate_supabase_uid_groups',
      (SELECT count(*)::int FROM supabase_uid_groups WHERE profile_count > 1),
    'profiles_in_duplicate_supabase_uid_groups',
      (SELECT coalesce(sum(profile_count), 0)::int FROM supabase_uid_groups WHERE profile_count > 1),
    'max_profiles_per_supabase_uid',
      (SELECT coalesce(max(profile_count), 0)::int FROM supabase_uid_groups),
    'profiles_where_id_equals_supabase_uid',
      count(*) FILTER (WHERE id = btrim(supabase_uid))::int,
    'profiles_where_id_differs_from_supabase_uid',
      count(*) FILTER (WHERE NULLIF(btrim(supabase_uid), '') IS NOT NULL AND id <> btrim(supabase_uid))::int,
    'profiles_with_firebase_uid', count(*) FILTER (WHERE NULLIF(btrim(firebase_uid), '') IS NOT NULL)::int,
    'distinct_firebase_uid_values', count(DISTINCT NULLIF(btrim(firebase_uid), ''))::int,
    'duplicate_firebase_uid_groups',
      (SELECT count(*)::int FROM firebase_uid_groups WHERE profile_count > 1),
    'profiles_in_duplicate_firebase_uid_groups',
      (SELECT coalesce(sum(profile_count), 0)::int FROM firebase_uid_groups WHERE profile_count > 1),
    'max_profiles_per_firebase_uid',
      (SELECT coalesce(max(profile_count), 0)::int FROM firebase_uid_groups),
    'duplicate_normalized_profile_email_groups',
      (SELECT count(*)::int FROM normalized_email_groups WHERE profile_count > 1),
    'profiles_in_duplicate_normalized_profile_email_groups',
      (SELECT coalesce(sum(profile_count), 0)::int FROM normalized_email_groups WHERE profile_count > 1),
    'firebase_uids_mapping_to_multiple_supabase_uids',
      (SELECT count(*)::int FROM firebase_to_supabase_groups WHERE supabase_uid_count > 1),
    'supabase_uids_mapping_to_multiple_firebase_uids',
      (SELECT count(*)::int FROM supabase_to_firebase_groups WHERE firebase_uid_count > 1),
    'profiles_marked_email_verified', count(*) FILTER (WHERE email_verified)::int
  ) AS value
  FROM active_profiles
),
reference_sources(source) AS (
  VALUES
    ('audit_log.actor_uid'),
    ('blogs.author_uid'),
    ('bookings.owner_uid'),
    ('bookings.guest_uid'),
    ('error_logs.user_id'),
    ('leads.owner_uid'),
    ('leads.guest_uid'),
    ('moderation_logs.author_uid'),
    ('notifications.uid'),
    ('utr_ledger.guest_uid'),
    ('venue_reviews.author_uid'),
    ('venues.owner_uid')
),
reference_rows(source, uid_value) AS (
  SELECT 'audit_log.actor_uid', actor_uid FROM public.audit_log
  UNION ALL SELECT 'blogs.author_uid', author_uid FROM public.blogs
  UNION ALL SELECT 'bookings.owner_uid', owner_uid FROM public.bookings
  UNION ALL SELECT 'bookings.guest_uid', guest_uid FROM public.bookings
  UNION ALL SELECT 'error_logs.user_id', user_id FROM public.error_logs
  UNION ALL SELECT 'leads.owner_uid', owner_uid FROM public.leads
  UNION ALL SELECT 'leads.guest_uid', guest_uid FROM public.leads
  UNION ALL SELECT 'moderation_logs.author_uid', author_uid FROM public.moderation_logs
  UNION ALL SELECT 'notifications.uid', uid FROM public.notifications
  UNION ALL SELECT 'utr_ledger.guest_uid', guest_uid FROM public.utr_ledger
  UNION ALL SELECT 'venue_reviews.author_uid', author_uid FROM public.venue_reviews
  UNION ALL SELECT 'venues.owner_uid', owner_uid FROM public.venues
),
classified_references AS (
  SELECT
    r.source,
    r.uid_value,
    EXISTS (SELECT 1 FROM active_profiles p WHERE p.id = r.uid_value) AS matches_profile_id,
    EXISTS (SELECT 1 FROM active_profiles p WHERE NULLIF(btrim(p.supabase_uid), '') = btrim(r.uid_value)) AS matches_supabase_uid,
    EXISTS (SELECT 1 FROM active_profiles p WHERE NULLIF(btrim(p.firebase_uid), '') = btrim(r.uid_value)) AS matches_firebase_uid
  FROM reference_rows r
  WHERE r.uid_value IS NOT NULL AND btrim(r.uid_value) <> ''
),
reference_summary AS (
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'source', s.source,
        'reference_rows', coalesce(x.reference_rows, 0),
        'distinct_reference_values', coalesce(x.distinct_reference_values, 0),
        'rows_matching_profile_id', coalesce(x.rows_matching_profile_id, 0),
        'rows_matching_supabase_uid', coalesce(x.rows_matching_supabase_uid, 0),
        'rows_matching_firebase_uid', coalesce(x.rows_matching_firebase_uid, 0),
        'rows_unmatched_across_all_uid_columns', coalesce(x.rows_unmatched_all, 0)
      )
      ORDER BY s.source
    ),
    '[]'::jsonb
  ) AS value
  FROM reference_sources s
  LEFT JOIN (
    SELECT
      source,
      count(*)::int AS reference_rows,
      count(DISTINCT uid_value)::int AS distinct_reference_values,
      count(*) FILTER (WHERE matches_profile_id)::int AS rows_matching_profile_id,
      count(*) FILTER (WHERE matches_supabase_uid)::int AS rows_matching_supabase_uid,
      count(*) FILTER (WHERE matches_firebase_uid)::int AS rows_matching_firebase_uid,
      count(*) FILTER (
        WHERE NOT matches_profile_id
          AND NOT matches_supabase_uid
          AND NOT matches_firebase_uid
      )::int AS rows_unmatched_all
    FROM classified_references
    GROUP BY source
  ) x ON x.source = s.source
),
uniqueness_summary AS (
  SELECT jsonb_build_object(
    'supabase_uid_has_valid_single_column_unique_index',
    EXISTS (
      SELECT 1
      FROM pg_index i
      JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_attribute a
        ON a.attrelid = t.oid
       AND a.attname = 'supabase_uid'
       AND NOT a.attisdropped
      WHERE t.oid = 'public.users'::regclass
        AND i.indisunique
        AND i.indisvalid
        AND i.indnkeyatts = 1
        AND i.indkey[0] = a.attnum
    ),
    'current_supabase_uid_index_is_unique',
    (SELECT i.indisunique
       FROM pg_index i
       JOIN pg_class idx ON idx.oid = i.indexrelid
      WHERE idx.relname = 'users_supabase_uid_idx'
        AND i.indrelid = 'public.users'::regclass
      LIMIT 1)
  ) AS value
)
SELECT jsonb_build_object(
  'generated_at', now(),
  'read_only', true,
  'email_match_semantics',
    'Candidate count only; normalized email is not proof of identity and must never trigger automatic linking.',
  'profile_summary', profile_summary.value,
  'auth_summary', auth_summary.value,
  'reference_summary', reference_summary.value,
  'uniqueness_summary', uniqueness_summary.value,
  'safety_note',
    'No raw identity values are returned. error_logs.user_id is an operational snapshot and must not be auto-linked or used to infer a user.'
) AS identity_crosswalk_diagnostic
FROM profile_summary, auth_summary, reference_summary, uniqueness_summary;
