WITH
profile_stats AS (
  SELECT
    count(*)::int AS profile_rows,
    count(*) FILTER (WHERE firebase_uid IS NOT NULL)::int AS legacy_firebase_uid_rows,
    count(*) FILTER (
      WHERE supabase_uid IS NOT NULL AND supabase_uid <> id
    )::int AS noncanonical_supabase_uid_rows
  FROM public.users
),
duplicate_stats AS (
  SELECT
    count(*)::int AS duplicate_supabase_uid_groups,
    coalesce(sum(profile_count - 1), 0)::int AS duplicate_supabase_uid_rows
  FROM (
    SELECT count(*)::int AS profile_count
    FROM public.users
    WHERE supabase_uid IS NOT NULL
    GROUP BY supabase_uid
    HAVING count(*) > 1
  ) duplicate_groups
),
auth_stats AS (
  SELECT
    count(*)::int AS auth_users,
    count(*) FILTER (
      WHERE NOT EXISTS (
        SELECT 1 FROM public.users profile
        WHERE profile.id = auth_user.id::text
      )
    )::int AS auth_users_without_canonical_profile
  FROM auth.users auth_user
),
table_stats AS (
  SELECT
    count(*)::int AS public_tables,
    count(*) FILTER (WHERE NOT relrowsecurity)::int AS public_tables_without_rls
  FROM pg_class
  WHERE relnamespace = 'public'::regnamespace
    AND relkind = 'r'
),
constraint_stats AS (
  SELECT
    count(*) FILTER (WHERE contype = 'f')::int AS public_foreign_keys,
    count(*) FILTER (WHERE contype = 'c')::int AS public_check_constraints
  FROM pg_constraint
  WHERE connamespace = 'public'::regnamespace
),
venue_stats AS (
  SELECT
    count(*) FILTER (
      WHERE status::text = 'published'
        AND deleted_at IS NULL
        AND owner_uid IS NULL
    )::int AS published_ownerless_venues,
    count(*) FILTER (
      WHERE status::text = 'published'
        AND deleted_at IS NULL
        AND verified IS NOT TRUE
    )::int AS published_unverified_venues
  FROM public.venues
),
normalized_blogs AS (
  SELECT
    status,
    deleted_at,
    regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') AS normalized_body
  FROM public.blogs
),
blog_stats AS (
  SELECT
    count(*) FILTER (
      WHERE status::text = 'published'
        AND deleted_at IS NULL
        AND (
          normalized_body ILIKE '%AI-verified fraud protection%'
          OR normalized_body ILIKE '%AI-verified inventory%'
          OR normalized_body ILIKE '%verified inventory%'
          OR normalized_body ILIKE '%verified venues%'
          OR normalized_body ILIKE '%secure, direct 20% UPI advance%'
          OR normalized_body ILIKE '%secure direct 20% UPI advance%'
          OR normalized_body ILIKE '%secure UPI advance payment%'
          OR normalized_body ILIKE '%secure UPI payments%'
          OR normalized_body ILIKE '%secure payment%'
          OR normalized_body ILIKE '%secure transaction%'
          OR normalized_body ILIKE '%payment is secure%'
          OR normalized_body ILIKE '%booking is secure%'
          OR normalized_body ILIKE '%secure booking%'
        )
    )::int AS published_articles_with_legacy_claim_patterns,
    count(*) FILTER (
      WHERE status::text = 'published'
        AND deleted_at IS NULL
        AND (
          normalized_body ILIKE '%UPI%'
          OR normalized_body ILIKE '%advance payment%'
        )
        AND normalized_body NOT ILIKE '%Payment and booking clarification%'
    )::int AS published_payment_articles_missing_clarification
  FROM normalized_blogs
)
SELECT
  profile_stats.profile_rows,
  auth_stats.auth_users,
  auth_stats.auth_users_without_canonical_profile,
  duplicate_stats.duplicate_supabase_uid_groups,
  duplicate_stats.duplicate_supabase_uid_rows,
  profile_stats.noncanonical_supabase_uid_rows,
  profile_stats.legacy_firebase_uid_rows,
  table_stats.public_tables,
  table_stats.public_tables_without_rls,
  constraint_stats.public_foreign_keys,
  constraint_stats.public_check_constraints,
  venue_stats.published_ownerless_venues,
  venue_stats.published_unverified_venues,
  blog_stats.published_articles_with_legacy_claim_patterns,
  blog_stats.published_payment_articles_missing_clarification,
  (SELECT count(*)::int FROM public.bookings) AS bookings,
  (SELECT count(*)::int FROM public.utr_ledger) AS utr_ledger_rows
FROM profile_stats, duplicate_stats, auth_stats, table_stats,
     constraint_stats, venue_stats, blog_stats;
