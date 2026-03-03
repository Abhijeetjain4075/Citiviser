// api/verify-blog.js
// AI Blog Verification + Advanced SEO + Auto Publish (Event Venue Platform)

import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export default async function handler(req, res) {

  // ───────────── CORS ─────────────
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // ───────────── ENVIRONMENT CHECK ─────────────
  const {
    GROQ_API_KEY,
    FIREBASE_PROJECT_ID,
    FIREBASE_CLIENT_EMAIL,
    FIREBASE_PRIVATE_KEY
  } = process.env;

  if (!GROQ_API_KEY || !FIREBASE_PROJECT_ID || !FIREBASE_CLIENT_EMAIL || !FIREBASE_PRIVATE_KEY) {
    return res.status(500).json({
      approved: false,
      reason: "Missing environment variables."
    });
  }

  // ───────────── REQUEST BODY ─────────────
  const { title, excerpt = "", body, category = "General" } = req.body || {};

  if (!title || !body) {
    return res.status(400).json({
      approved: false,
      reason: "Title and body are required."
    });
  }

  // Clean body (prevent token explosion)
  const cleanBody = body
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6000);

  const wordCount = cleanBody.split(/\s+/).filter(Boolean).length;

  if (wordCount < 200) {
    return res.status(200).json({
      approved: false,
      reason: "Content must be at least 200 words."
    });
  }

  // ───────────── HIGH-INTENT SEO PROMPT ─────────────
  const prompt = `
You are a senior SEO strategist and EEAT auditor for an India-based event venue and stays booking marketplace.

Platform focus:
- Wedding venues
- Banquet halls
- Resorts for events
- Corporate event spaces
- Party halls
- Villas and stays for celebrations
- Destination event properties

Your task:
1) APPROVE or REJECT the article.
2) If approved, optimize for:
   - Commercial intent SEO
   - City-level GEO targeting (India focus)
   - AEO (FAQ rich snippet readiness)
   - EEAT (Experience, Expertise, Authority, Trust)
   - Booking conversion alignment

APPROVE ONLY IF:
- Highly relevant to event venues, event stays, banquet halls, wedding locations, corporate venues.
- Minimum 200 words.
- Non-spam.
- Real informational or commercial value.

REJECT IF:
- Generic travel blog.
- Irrelevant lifestyle topic.
- Crypto, gambling, adult, politics.
- Thin content.

Respond ONLY as valid JSON.

If APPROVED:

{
  "approved": true,
  "reason": "",
  "seo": {
    "primaryKeyword": "",
    "secondaryKeywords": [],
    "searchIntent": "",
    "optimizedTitle": "",
    "metaDescription": "",
    "slug": "",
    "recommendedInternalTopics": []
  },
  "aeo": {
    "faqs": [
      { "question": "", "answer": "" }
    ]
  },
  "geo": {
    "targetCities": [],
    "localSignalsToAdd": []
  },
  "eeat": {
    "experienceSignals": [],
    "expertiseSignals": [],
    "authoritySignals": [],
    "trustSignals": []
  },
  "conversion": {
    "suggestedCTAs": [],
    "bookingIntentSignals": []
  }
}

If REJECTED:

{
  "approved": false,
  "reason": ""
}

Article:
Title: ${title}
Category: ${category}
Word Count: ${wordCount}
Excerpt: ${excerpt}
Body: ${cleanBody}
`;

  try {

    // ───────────── GROQ API CALL ─────────────
    const aiResponse = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: JSON.stringify({
          model: "llama-3.1-8b-instant",
          temperature: 0.2,
          max_tokens: 1500,
          messages: [{ role: "user", content: prompt }],
        }),
      }
    );

    if (!aiResponse.ok) {
      return res.status(502).json({
        approved: false,
        reason: "AI verification failed."
      });
    }

    const aiData = await aiResponse.json();
    const rawContent = aiData.choices?.[0]?.message?.content?.trim() || "";

    const cleaned = rawContent.replace(/```json|```/gi, "").trim();

    let result;
    try {
      result = JSON.parse(cleaned);
    } catch (err) {
      return res.status(200).json({
        approved: false,
        reason: "AI returned invalid JSON."
      });
    }

    if (!result.approved) {
      return res.status(200).json({
        approved: false,
        reason: result.reason || "Rejected by AI."
      });
    }

    // ───────────── FIREBASE INIT (SAFE) ─────────────
    if (!getApps().length) {
      initializeApp({
        credential: cert({
          projectId: FIREBASE_PROJECT_ID,
          clientEmail: FIREBASE_CLIENT_EMAIL,
          privateKey: FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
        }),
      });
    }

    const db = getFirestore();

    const slug =
      result?.seo?.slug ||
      title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    // ───────────── SAVE BLOG ─────────────
    const docRef = await db.collection("blogs").add({
      title,
      excerpt,
      body,
      category,
      slug,
      seo: result.seo,
      aeo: result.aeo,
      geo: result.geo,
      eeat: result.eeat,
      conversion: result.conversion,
      wordCount,
      status: "published",
      createdAt: new Date()
    });

    return res.status(200).json({
      approved: true,
      id: docRef.id,
      slug,
      seo: result.seo
    });

  } catch (error) {
    console.error("Server error:", error);
    return res.status(500).json({
      approved: false,
      reason: "Internal server error."
    });
  }
}
