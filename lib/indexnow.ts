// lib/indexnow.ts

export async function pingIndexNow(url: string) {
  // 👇 Updated with your real Bing API Key
  const API_KEY = "8addc1b12a0e40b0801e90de004ac22f"; 
  const HOST = "citiviser.vercel.app";
  
  const payload = {
    host: HOST,
    key: API_KEY,
    keyLocation: `https://${HOST}/${API_KEY}.txt`,
    urlList: [url],
  };

  try {
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
    });

    if (response.ok) {
      console.log(`🚀 IndexNow: ${url} submitted successfully!`);
      return { success: true };
    } else {
      const errorData = await response.text();
      console.error("❌ IndexNow Error:", errorData);
      return { success: false, error: errorData };
    }
  } catch (error) {
    console.error("❌ IndexNow Network Error:", error);
    return { success: false, error };
  }
}
