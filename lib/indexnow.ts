// lib/indexnow.ts

const HOST_ENV = process.env.NEXT_PUBLIC_BASE_URL || "https://citiviser.vercel.app";

export async function submitBulkIndexNow(urls: string[]) {
  // FIX: API key moved from hardcoded source to env var. The previous literal
  // value was committed to git history and would need rotating. Now read from
  // INDEXNOW_API_KEY; INDEXNOW_HOST overrides the default host if set.
  const API_KEY = process.env.INDEXNOW_API_KEY;
  const HOST    = process.env.INDEXNOW_HOST || new URL(HOST_ENV).host;

  if (!API_KEY) {
    console.warn(
      "[indexnow] INDEXNOW_API_KEY env var is not set — IndexNow submissions are disabled. " +
      "Add INDEXNOW_API_KEY to your Vercel environment variables to enable."
    );
    return { success: false, error: "INDEXNOW_API_KEY not configured" };
  }

  const payload = {
    host: HOST,
    key: API_KEY,
    keyLocation: `https://${HOST}/${API_KEY}.txt`,
    urlList: urls,
  };

  try {
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });

    if (response.ok || response.status === 200 || response.status === 202) {
      console.log(`🚀 IndexNow: Successfully submitted ${urls.length} URLs!`);
      return { success: true, count: urls.length };
    } else {
      const errorData = await response.text();
      console.error("❌ IndexNow Error:", errorData);
      return { success: false, error: errorData };
    }
  } catch (error) {
    console.error("❌ IndexNow Network Error:", error);
    return { success: false, error: error?.toString() };
  }
}
