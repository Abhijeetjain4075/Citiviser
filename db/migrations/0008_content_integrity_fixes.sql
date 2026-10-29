-- 0008_content_integrity_fixes.sql
--
-- Preserve content while withdrawing an unsubstantiated verification/visibility claim.
-- The article stays in the database for editorial revision; it is not deleted.
DO $content_preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM public.blogs
     WHERE slug = 'citiviser-png-transition-advisory'
       AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Expected PNG Transition Advisory article was not found; review content migration target';
  END IF;
END
$content_preflight$;

UPDATE public.blogs
   SET status = 'pending',
       published_at = NULL,
       updated_at = now()
 WHERE slug = 'citiviser-png-transition-advisory'
   AND deleted_at IS NULL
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
DO $cta_preflight$
DECLARE
  expected_count integer;
BEGIN
  SELECT count(*) INTO expected_count
    FROM public.blogs
   WHERE slug IN (
     'jodhpur-rooftop-venues-monsoon-39lj',
     'farmhouse-in-patna-during-monsoon-s1pi',
     'premium-resort-bhopal-summer-2ls4',
     'varanasi-conference-rooms-summer-huw3',
     'vadodara-summer-banquet-halls-2ov5'
   )
     AND deleted_at IS NULL;
  IF expected_count <> 5 THEN
    RAISE EXCEPTION 'Expected all five audited CTA articles; found %', expected_count;
  END IF;
END
$cta_preflight$;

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
