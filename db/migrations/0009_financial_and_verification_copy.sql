-- 0009_financial_and_verification_copy.sql
--
-- Published articles contained unsupported AI-verification, venue-verification,
-- and payment-security promises. Preserve each full article, replace only exact
-- claim phrases, append a transparent direct-to-host payment clarification, and
-- fail closed if those known unsupported phrases remain.
WITH source AS (
  SELECT id, body,
         regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') AS normalized_body
    FROM public.blogs
   WHERE status = 'published'
     AND deleted_at IS NULL
),
candidates AS (
  SELECT
    id,
    body,
    regexp_replace(
      regexp_replace(
        regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(
                regexp_replace(
                  regexp_replace(
                    regexp_replace(
                      regexp_replace(
                        normalized_body,
                        'AI-verified fraud protection',
                        'advice to verify the recipient and booking terms before paying',
                        'gi'
                      ),
                      'AI-verified inventory',
                      'public listing catalogue',
                      'gi'
                    ),
                    'verified inventory',
                    'public listing catalogue',
                    'gi'
                  ),
                  'verified venues',
                  'published venue listings',
                  'gi'
                ),
                'secure,?[[:space:]]+direct 20% UPI advance payments?',
                '20% UPI advance paid directly to the host after quote acceptance',
                'gi'
              ),
              'secure UPI advance payments?',
              'UPI advance paid directly to the host after quote acceptance',
              'gi'
            ),
            'secure UPI payments?',
            'UPI payment made directly to the host',
            'gi'
          ),
          'secure transactions?',
          'direct-to-host payment process',
          'gi'
        ),
        'payment is secure',
        'the payment recipient should be verified by the guest',
        'gi'
      ),
      'booking is secure',
      'the host must confirm receipt and booking status',
      'gi'
      ),
      'secure booking',
      'host-confirmed booking',
      'gi'
      ),
      'secure[[:space:]]+payments?([[:space:]]+(options?|methods?|process(es)?|systems?|flow|channels?))?',
      'direct-to-host payment process',
      'gi'
    ) AS rewritten_body
  FROM source
  WHERE (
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
      OR (
        (normalized_body ILIKE '%UPI%' OR normalized_body ILIKE '%advance payment%')
        AND normalized_body NOT ILIKE '%Payment and booking clarification%'
      )
    )
),
rendered AS (
  SELECT
    id,
    rewritten_body,
    CASE
      WHEN rewritten_body ~* '^[[:space:]]*(?:<!doctype[[:space:]]+html[[:space:]>]|<html[[:space:]>]|<(?:p|div|h[1-6]|ul|ol|li|table|tr|td|th|img|br|span|section|article|figure)[[:space:]/>])' THEN
        rtrim(rewritten_body) ||
        '<hr><h3>Payment and booking clarification</h3><p>Any UPI advance is paid directly to the venue host; Citiviser does not process or hold funds in escrow. Confirm the recipient, amount, availability and cancellation/refund terms directly with the host before paying. A UTR/reference is not proof of receipt or a confirmed booking; wait for the host to confirm receipt and booking status.</p>'
      ELSE
        rtrim(rewritten_body) ||
        E'\n\n---\n\n### Payment and booking clarification\n\nAny UPI advance is paid directly to the venue host; Citiviser does not process or hold funds in escrow. Confirm the recipient, amount, availability and cancellation/refund terms directly with the host before paying. A UTR/reference is not proof of receipt or a confirmed booking; wait for the host to confirm receipt and booking status.\n'
    END AS next_body
  FROM candidates
)
UPDATE public.blogs AS b
   SET body = CASE
         WHEN regexp_replace(b.body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%Payment and booking clarification%' THEN r.rewritten_body
         ELSE r.next_body
       END,
       updated_at = now()
  FROM rendered AS r
 WHERE b.id = r.id
   AND b.body IS DISTINCT FROM CASE
     WHEN regexp_replace(b.body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%Payment and booking clarification%' THEN r.rewritten_body
     ELSE r.next_body
   END;

DO $verify_editorial_copy$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.blogs
     WHERE status = 'published'
       AND deleted_at IS NULL
       AND (
         regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%AI-verified fraud protection%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%AI-verified inventory%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%verified inventory%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%verified venues%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure, direct 20% UPI advance%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure direct 20% UPI advance%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure UPI advance payment%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure UPI payments%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure payment%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure transaction%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%payment is secure%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%booking is secure%'
         OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%secure booking%'
       )
  ) THEN
    RAISE EXCEPTION 'Unsupported verification or payment-security claims remain in published blog content';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.blogs
     WHERE status = 'published'
       AND deleted_at IS NULL
       AND (regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%UPI%' OR regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') ILIKE '%advance payment%')
       AND regexp_replace(body, '&nbsp;|&#160;|&#xA0;', ' ', 'gi') NOT ILIKE '%Payment and booking clarification%'
  ) THEN
    RAISE EXCEPTION 'A published payment-related article is missing the direct-payment clarification';
  END IF;
END
$verify_editorial_copy$;
