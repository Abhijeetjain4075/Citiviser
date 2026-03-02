// api/verify-blog.js
// Vercel Serverless Function — Anthropic proxy for blog AI verification
// API key is read from Vercel environment variable ANTHROPIC_API_KEY (never exposed to browser)

export default async function handler(req, res) {

  // ── CORS headers — allow your Vercel domain only ──
  res.setHeader('Access-Control-Allow-Origin', 'https://citiviser.vercel.app');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  // Preflight
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Only POST allowed
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Read API key from Vercel env — NEVER from request
  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    console.error('[verify-blog] ANTHROPIC_API_KEY env var not set');
    return res.status(500).json({ error: 'Server configuration error — API key missing' });
  }

  // Parse body
  const { title, excerpt, body, category } = req.body || {};
  if (!title || !body) {
    return res.status(400).json({ error: 'Missing required fields: title, body' });
  }

  // Sanitise body — strip HTML tags for AI review, cap at 3000 chars
  const cleanBody = body
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  // System prompt — content moderation for Citiviser blog
  const systemPrompt = `You are the content moderator for Citiviser — an AI-governed marketplace for verified event venues and stays in India.

Review this blog submission and decide whether to approve or reject it.

APPROVE if the article:
- Relates to event venues, banquet halls, farmhouses, resorts, conference rooms, homestays or stays in India
- Covers wedding/event planning, venue booking tips, travel, host guides, or Citiviser platform experience
- Contains genuine, helpful, first-hand or well-researched content
- Has at least 200 words of substantive writing

REJECT if the article:
- Is spam, off-topic, or unrelated to venues/events/travel/Citiviser
- Contains harmful content, hate speech, or deliberate misinformation  
- Has fewer than 200 words or is clearly low-quality filler
- Promotes unrelated products or contains excessive promotional links

Respond ONLY with a valid JSON object — no markdown, no backticks, no extra text:
{"approved":true,"reason":"one concise sentence explaining the decision","improvedExcerpt":"improved 1-sentence summary if approved, empty string if rejected","seoTitle":"better SEO-optimised title if approved, empty string if rejected"}`;

  const userMessage = `Please review this article:

Title: ${title}
Category: ${category || 'uncategorized'}
Word count: ${wordCount}
Summary: ${excerpt || '(none provided)'}

Article body:
${cleanBody}`;

  try {
    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':    'application/json',
        'x-api-key':       ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-haiku-4-5-20251001',  // Fast + cheap for moderation
        max_tokens: 400,
        system:     systemPrompt,
        messages:   [{ role: 'user', content: userMessage }],
      }),
    });

    if (!anthropicRes.ok) {
      const errText = await anthropicRes.text();
      console.error('[verify-blog] Anthropic error:', anthropicRes.status, errText);
      return res.status(502).json({ error: `Anthropic API error: ${anthropicRes.status}` });
    }

    const data = await anthropicRes.json();
    const raw  = data.content?.map(c => c.text || '').join('').trim();

    // Strip any accidental markdown fences
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const result  = JSON.parse(cleaned);

    return res.status(200).json(result);

  } catch (err) {
    console.error('[verify-blog] Unexpected error:', err);
    return res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
}
