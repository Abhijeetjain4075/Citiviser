// api/verify-blog.js
export default async function handler(req, res) {

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  if (!ANTHROPIC_API_KEY) {
    return res.status(500).json({ error: 'Server config error: API key missing' });
  }

  const { title, excerpt, body, category } = req.body || {};
  if (!title || !body) {
    return res.status(400).json({ error: 'Missing required fields: title, body' });
  }

  const cleanBody = body
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  const systemPrompt = `You are the content moderator for Citiviser — an AI-governed marketplace for verified event venues and stays in India.

APPROVE if: relevant to venues, events, weddings, travel, stays in India; genuine helpful content; 200+ words.
REJECT if: spam, off-topic, harmful, under 200 words.

Respond ONLY with valid JSON, no markdown, no backticks:
{"approved":true,"reason":"one sentence","improvedExcerpt":"improved excerpt if approved else empty string","seoTitle":"better SEO title if approved else empty string"}`;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-6',
        max_tokens: 400,
        system:     systemPrompt,
        messages: [{
          role:    'user',
          content: `Title: ${title}\nCategory: ${category || 'General'}\nWord count: ${wordCount}\nExcerpt: ${excerpt || ''}\n\nBody:\n${cleanBody}`,
        }],
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.error('[verify-blog] Anthropic error:', response.status, errBody);
      return res.status(502).json({ error: `Anthropic API returned ${response.status}`, detail: errBody });
    }

    const data   = await response.json();
    const raw    = (data.content || []).map(c => c.text || '').join('').trim();
    const cleaned = raw.replace(/```json|```/g, '').trim();
    const result  = JSON.parse(cleaned);

    return res.status(200).json(result);

  } catch (err) {
    console.error('[verify-blog] Error:', err);
    return res.status(500).json({ error: err.message });
  }
}
