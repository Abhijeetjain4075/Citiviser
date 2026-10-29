-- 0008_content_integrity_fixes.sql
--
-- Preserve content while withdrawing an unsubstantiated verification/visibility claim.
-- The article stays in the database for editorial revision; it is not deleted.
-- Preserve a private rollback snapshot before changing published editorial data.
-- This schema is not part of the public API and all client/service grants are denied.
CREATE SCHEMA IF NOT EXISTS citiviser_remediation_20261029;
REVOKE ALL ON SCHEMA citiviser_remediation_20261029 FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE IF NOT EXISTS citiviser_remediation_20261029.blogs_before_editorial_20261029 (
  blog_id text PRIMARY KEY,
  snapshot_taken_at timestamptz NOT NULL DEFAULT now(),
  row_data jsonb NOT NULL
);
REVOKE ALL ON TABLE citiviser_remediation_20261029.blogs_before_editorial_20261029
  FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE citiviser_remediation_20261029.blogs_before_editorial_20261029 ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS deny_client_access ON citiviser_remediation_20261029.blogs_before_editorial_20261029;
CREATE POLICY deny_client_access
  ON citiviser_remediation_20261029.blogs_before_editorial_20261029
  AS RESTRICTIVE FOR ALL TO anon, authenticated, service_role
  USING (false) WITH CHECK (false);

WITH normalized AS (
  SELECT b.*,
         regexp_replace(b.body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') AS normalized_body
    FROM public.blogs AS b
)
INSERT INTO citiviser_remediation_20261029.blogs_before_editorial_20261029 (blog_id, row_data)
SELECT b.id, to_jsonb(b) - 'normalized_body'
  FROM normalized AS b
 WHERE b.deleted_at IS NULL
   AND (
     b.slug IN (
       'citiviser-png-transition-advisory',
       'ahmedabads-hidden-gems',
       'ahmedabads-hidden-gems-3',
       'bhopal-summer-conference-rooms-6qqw',
       'premium-resort-bhopal-summer-2ls4',
       'coimbatore-gems',
       'coimbatore-hidden-gems',
       'conference-rooms-in-lucknow-summer-22b2',
       'lucknow-conference-rooms-monsoon-lqjv',
       'lucknow-event-spaces',
       'lucknow-events',
       'luxury-on-budget',
       'luxury-on-budget-2',
       'madurai-marriage-gardens-monsoon-guide-i3t3',
       'madurai-marriage-gardens-monsoon-guide-o835',
       'maximize-roi-corporate-offsites-pune',
       'maximize-roi-on-event-decor-budgets',
       'rooftop-bliss-in-pune',
       'rooftop-venues-in-ludhiana-during-monsoon-wm1h',
       'premium-resort-hyderabad-summer-n7s3',
       'premium-resort-in-indore-summer-qzik',
       'summer-marriage-garden-indore-894h',
       'summer-wedding-venues-in-madurai-ksgs',
       'jodhpur-rooftop-venues-monsoon-39lj',
       'farmhouse-in-patna-during-monsoon-s1pi',
       'varanasi-conference-rooms-summer-huw3',
       'vadodara-summer-banquet-halls-2ov5'
     )
     OR (
       b.status = 'published'
       AND (
         b.normalized_body ILIKE '%AI-verified fraud protection%'
         OR b.normalized_body ILIKE '%AI-verified inventory%'
         OR b.normalized_body ILIKE '%verified inventory%'
         OR b.normalized_body ILIKE '%verified venues%'
         OR b.normalized_body ILIKE '%secure, direct 20% UPI advance%'
         OR b.normalized_body ILIKE '%secure direct 20% UPI advance%'
         OR b.normalized_body ILIKE '%secure UPI advance payment%'
         OR b.normalized_body ILIKE '%secure UPI payments%'
         OR b.normalized_body ILIKE '%secure payment%'
         OR b.normalized_body ILIKE '%secure transaction%'
         OR b.normalized_body ILIKE '%payment is secure%'
         OR b.normalized_body ILIKE '%booking is secure%'
         OR b.normalized_body ILIKE '%secure booking%'
         OR (
           (b.normalized_body ILIKE '%UPI%' OR b.normalized_body ILIKE '%advance payment%')
           AND b.normalized_body NOT ILIKE '%Payment and booking clarification%'
         )
       )
     )
   )
ON CONFLICT (blog_id) DO NOTHING;

DO $verify_private_snapshot$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.role_table_grants
     WHERE table_schema = 'citiviser_remediation_20261029'
       AND table_name = 'blogs_before_editorial_20261029'
       AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role')
  ) THEN
    RAISE EXCEPTION 'Editorial backup table unexpectedly has client/service role grants';
  END IF;
  IF has_schema_privilege('anon', 'citiviser_remediation_20261029', 'USAGE')
     OR has_schema_privilege('authenticated', 'citiviser_remediation_20261029', 'USAGE') THEN
    RAISE EXCEPTION 'Editorial backup schema is accessible to browser roles';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM citiviser_remediation_20261029.blogs_before_editorial_20261029 LIMIT 1
  ) THEN
    RAISE EXCEPTION 'Editorial backup snapshot is empty; refusing to modify live content without a rollback record';
  END IF;
END
$verify_private_snapshot$;

DO $content_preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM public.blogs
     WHERE slug = 'citiviser-png-transition-advisory'
       AND deleted_at IS NULL
  ) THEN
    RAISE WARNING 'PNG Transition Advisory article is absent in this environment; no targeted status change is needed';
  END IF;
END
$content_preflight$;

UPDATE public.blogs
   SET status = 'pending',
       published_at = NULL,
       updated_at = now()
 WHERE slug = 'citiviser-png-transition-advisory'
   AND deleted_at IS NULL
   AND status = 'published'
   AND status = 'published';

-- Known same-title pairs from the live catalogue. Unique, descriptive SEO titles
-- improve route-level metadata without rewriting author-edited visible titles or bodies.
WITH seo_title_fixes(slug, seo_title) AS (
  VALUES
    ('ahmedabads-hidden-gems', 'Ahmedabad Hidden Gems: Local Event Venues | Citiviser'),
    ('ahmedabads-hidden-gems-3', 'Ahmedabad Hidden Gems: Wedding and Party Venues | Citiviser'),
    ('bhopal-summer-conference-rooms-6qqw', 'Bhopal Summer Conference Rooms: Planning Guide | Citiviser'),
    ('premium-resort-bhopal-summer-2ls4', 'Premium Resorts in Bhopal for Summer Stays | Citiviser'),
    ('coimbatore-gems', 'Coimbatore Gems: Event Venues and Stay Ideas | Citiviser'),
    ('coimbatore-hidden-gems', 'Coimbatore Hidden Gems: Local Venue Guide | Citiviser'),
    ('conference-rooms-in-lucknow-summer-22b2', 'Lucknow Conference Rooms: Summer Planning | Citiviser'),
    ('lucknow-conference-rooms-monsoon-lqjv', 'Lucknow Conference Rooms: Monsoon Guide | Citiviser'),
    ('lucknow-event-spaces', 'Lucknow Event Venues for Weddings and Gatherings | Citiviser'),
    ('lucknow-events', 'Lucknow Events: Venue Planning Guide | Citiviser'),
    ('luxury-on-budget', 'Luxury on a Budget: Venue and Stay Planning | Citiviser'),
    ('luxury-on-budget-2', 'Luxury on a Budget: Compare Options Before Booking | Citiviser'),
    ('madurai-marriage-gardens-monsoon-guide-i3t3', 'Madurai Marriage Gardens: Monsoon Planning | Citiviser'),
    ('madurai-marriage-gardens-monsoon-guide-o835', 'Madurai Marriage Gardens: Choosing a Venue | Citiviser'),
    ('maximize-roi-corporate-offsites-pune', 'Maximize ROI on Corporate Offsites in Pune | Citiviser'),
    ('maximize-roi-on-event-decor-budgets', 'Maximize ROI on Event Decor Budgets | Citiviser'),
    ('rooftop-bliss-in-pune', 'Rooftop Venues in Pune: Event Planning Guide | Citiviser'),
    ('rooftop-venues-in-ludhiana-during-monsoon-wm1h', 'Ludhiana Rooftop Venues: Monsoon Guide | Citiviser'),
    ('premium-resort-hyderabad-summer-n7s3', 'Hyderabad Premium Resorts for Summer Stays | Citiviser'),
    ('premium-resort-in-indore-summer-qzik', 'Indore Premium Resorts: Summer Stay Guide | Citiviser'),
    ('summer-marriage-garden-indore-894h', 'Indore Marriage Gardens: Summer Wedding Guide | Citiviser'),
    ('summer-wedding-venues-in-madurai-ksgs', 'Madurai Wedding Venues for Summer Events | Citiviser')
)
UPDATE public.blogs AS b
   SET seo_title = f.seo_title,
       updated_at = now()
  FROM seo_title_fixes AS f
 WHERE b.slug = f.slug
   AND b.deleted_at IS NULL
   AND b.seo_title IS DISTINCT FROM f.seo_title;

-- CTA category parameters must use canonical database categories. The public
-- API supports aliases for backward compatibility, but generated content should
-- emit canonical URLs to keep SEO/internal-link targets stable.
UPDATE public.blogs
   SET body = replace(
                replace(body, 'category=Rooftop%20Venue', 'category=Rooftop'),
                'category=Premium%20Resort', 'category=Resort'
              ),
       updated_at = now()
 WHERE slug IN (
   'jodhpur-rooftop-venues-monsoon-39lj',
   'premium-resort-bhopal-summer-2ls4'
 )
   AND deleted_at IS NULL
   AND (
     position('category=Rooftop%20Venue' in body) > 0
     OR position('category=Premium%20Resort' in body) > 0
   );
