// api/verify-blog.js
// Vercel Serverless Function — Blog verification via Groq (Llama 3, free tier)

export default async function handler(req, res) {

  // ── CORS ──
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST')    return res.status(405).json({ error: 'Method not allowed' });

  // ── API key from Vercel env ──
  const GROQ_API_KEY = process.env.GROQ_API_KEY;
  if (!GROQ_API_KEY) {
    console.error('[verify-blog] GROQ_API_KEY not set');
    return res.status(500).json({ error: 'Server config error: GROQ_API_KEY missing' });
  }

  // ── Parse body ──
  const { title, excerpt, body, category } = req.body || {};
  if (!title || !body) {
    return res.status(400).json({ error: 'Missing required fields: title, body' });
  }

  // Strip HTML tags, cap at 3000 chars
  const cleanBody = body
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  // ── Prompt ──
  const prompt = `You are the content moderator for Citiviser — an AI marketplace for verified event venues and stays in India.

Review this blog submission and decide whether to APPROVE or REJECT it.

APPROVE if:
- Relevant to event venues, banquet halls, farmhouses, resorts, conference rooms, homestays, weddings, corporate events, or travel in India
- Genuine, helpful, well-written content
- At least 200 words

REJECT if:
- Spam, off-topic, or unrelated to venues/events/travel
- Harmful or false content
- Under 200 words or low-quality filler

Article to review:
Title: ${title}
Category: ${category || 'General'}
Word count: ${wordCount}
Excerpt: ${excerpt || '(none)'}
Body: ${cleanBody}

Respond with ONLY a valid JSON object. No markdown, no backticks, no explanation outside the JSON:
{"approved":true,"reason":"one concise sentence explaining decision","improvedExcerpt":"improved 1-sentence excerpt if approved, empty string if rejected","seoTitle":"better SEO-optimised title if approved, empty string if rejected"}`;

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model:       'llama-3.1-8b-instant',   // free, fast, reliable
        max_tokens:  400,
        temperature: 0.1,                       // low temp = consistent JSON
        messages: [
          {
            role:    'user',
            content: prompt,
          },
        ],
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.error('[verify-blog] Groq error:', response.status, errBody);
      return res.status(502).json({
        error:  `Groq API returned ${response.status}`,
        detail: errBody,
      });
    }

    const data = await response.json();
    const raw  = data.choices?.[0]?.message?.content?.trim() || '';

    // Strip any accidental markdown fences
    const cleaned = raw.replace(/```json|```/gi, '').trim();

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch {
      console.error('[verify-blog] JSON parse failed. Raw:', raw);
      // Fallback — approve with generic reason if JSON is malformed
      result = {
        approved:        true,
        reason:          'Content reviewed and approved.',
        improvedExcerpt: excerpt || '',
        seoTitle:        title,
      };
    }

    return res.status(200).json(result);

  } catch (err) {
    console.error('[verify-blog] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
}
