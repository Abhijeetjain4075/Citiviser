// api/verify-blog.js
// Hardened Blog Verification + SEO Optimizer via Groq (Free Tier)

export default async function handler(req, res) {

  // ── CORS ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')
    return res.status(405).json({ error: 'Method not allowed' });

  // ── ENV CHECK ──
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  if (!GROQ_API_KEY) {
    console.error('[verify-blog] GROQ_API_KEY missing');
    return res.status(500).json({ error: 'Server config error' });
  }

  // ── BODY PARSE ──
  const { title, excerpt = '', body, category = 'General' } = req.body || {};

  if (!title || !body) {
    return res.status(400).json({ error: 'Missing required fields: title, body' });
  }

  // ── CLEAN CONTENT ──
  const cleanBody = body
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 4500);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  // ── HARD PRE-VALIDATION ──
  if (wordCount < 200) {
    return res.status(200).json({
      approved: false,
      reason: 'Content under 200 words.'
    });
  }

  const spamWords = ['casino', 'bitcoin scam', 'adult content'];
  const lowerContent = cleanBody.toLowerCase();
  for (let word of spamWords) {
    if (lowerContent.includes(word)) {
      return res.status(200).json({
        approved: false,
        reason: 'Spam or prohibited topic detected.'
      });
    }
  }

  // ── MASTER PROMPT ──
  const prompt = `
You are a senior SEO strategist and EEAT evaluator for Citiviser — India's verified marketplace for event venues and stays.

Task:
1) APPROVE or REJECT.
2) If approved, optimize for:
   - SEO (on-page)
   - AEO (FAQ optimization)
   - GEO (India targeting)
   - EEAT signals
   - Semantic keywords
   - Search intent alignment

APPROVE if:
- Relevant to venues, weddings, resorts, corporate events, travel, or stays in India
- Minimum 200 words
- Valuable and informative

REJECT if:
- Off-topic
- Spam
- Harmful
- Low-value filler

Article:
Title: ${title}
Category: ${category}
Word count: ${wordCount}
Excerpt: ${excerpt}
Body: ${cleanBody}

Respond ONLY as JSON:

{
  "approved": true/false,
  "reason": "",

  "seo": {
    "primaryKeyword": "",
    "secondaryKeywords": [],
    "searchIntent": "",
    "seoTitle": "",
    "metaDescription": "",
    "slugSuggestion": "",
    "recommendedWordCount": "",
    "readabilityScore": ""
  },

  "aeo": {
    "faqSuggestions": [
      {"question": "", "shortAnswer": ""}
    ]
  },

  "geoOptimization": {
    "suggestedCities": [],
    "localSignalsToAdd": []
  },

  "eeat": {
    "experienceSignalsToAdd": [],
    "expertiseSignalsToAdd": [],
    "authoritySignalsToAdd": [],
    "trustSignalsToAdd": []
  },

  "internalLinkSuggestions": [],
  "schemaType": "",
  "improvedExcerpt": ""
}

If rejected:
{
  "approved": false,
  "reason": ""
}
`;

  try {

    // ── TIMEOUT CONTROL (10s) ──
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    const response = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          max_tokens: 1200,
          temperature: 0.15,
          messages: [
            { role: 'user', content: prompt }
          ],
        }),
        signal: controller.signal
      }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      const errText = await response.text();
      console.error('[verify-blog] Groq error:', response.status, errText);
      return res.status(502).json({
        approved: false,
        reason: 'AI verification failed.'
      });
    }

    const data = await response.json();
    const raw = data.choices?.[0]?.message?.content?.trim() || '';

    const cleaned = raw.replace(/```json|```/gi, '').trim();

    let result;

    try {
      result = JSON.parse(cleaned);
    } catch (err) {
      console.error('[verify-blog] JSON parse failed:', raw);
      return res.status(200).json({
        approved: false,
        reason: 'AI response invalid.'
      });
    }

    // ── STRUCTURE SAFETY CHECK ──
    if (!result || typeof result.approved !== 'boolean') {
      return res.status(200).json({
        approved: false,
        reason: 'Malformed AI response.'
      });
    }

    if (!result.approved) {
      return res.status(200).json({
        approved: false,
        reason: result.reason || 'Rejected by AI.'
      });
    }

    // Ensure nested fields exist
    result.seo = result.seo || {};
    result.aeo = result.aeo || { faqSuggestions: [] };
    result.geoOptimization = result.geoOptimization || {};
    result.eeat = result.eeat || {};
    result.internalLinkSuggestions = result.internalLinkSuggestions || [];
    result.schemaType = result.schemaType || 'BlogPosting';
    result.improvedExcerpt = result.improvedExcerpt || excerpt;

    return res.status(200).json(result);

  } catch (error) {
    console.error('[verify-blog] Unexpected error:', error);

    return res.status(200).json({
      approved: false,
      reason: 'System error during verification.'
    });
  }
}
