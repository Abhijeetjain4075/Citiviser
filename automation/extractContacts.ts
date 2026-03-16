import axios from "axios";
import * as cheerio from "cheerio";
import https from "https";

export async function extractContactsDynamically(url: string | null, existingPhone: string) {
  let email = "";
  let phone = existingPhone; // Keep the OSM phone if we already have it

  // 1. Validate the URL before wasting time
  if (!url || url.includes("google.com/search") || url.includes("facebook.com") || url.trim() === "") {
    return { email, phone };
  }

  // 2. Normalize the URL (add http if missing)
  const targetUrl = url.startsWith("http") ? url : `http://${url}`;

  // 3. The "Ignore Expired SSL" Hack (Crucial for Indian small business sites)
  const httpsAgent = new https.Agent({ rejectUnauthorized: false });

  try {
    // 🎭 Mask the bot as a standard Windows Chrome Browser
    const { data } = await axios.get(targetUrl, {
      timeout: 6000, // ⏱️ Fail-fast after 6 seconds
      httpsAgent,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8"
      }
    });

    const $ = cheerio.load(data);

    // --- EMAIL EXTRACTION LOGIC ---
    
    // Attempt A: Look for official hidden 'mailto:' links
    $('a[href^="mailto:"]').each((_, el) => {
      const href = $(el).attr('href');
      if (href && !email) {
        email = href.replace('mailto:', '').split('?')[0].trim();
      }
    });

    // Attempt B: Brute-force read the entire website text using Regex
    if (!email) {
      const bodyText = $('body').text();
      // Strict regex that ignores image files like .png, .jpg, .webp
      const emailMatch = bodyText.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.(?!png|jpg|jpeg|gif|webp)[a-zA-Z0-9_-]+)/i);
      if (emailMatch) {
        email = emailMatch[1].trim();
      }
    }

    // --- PHONE EXTRACTION LOGIC ---
    
    // Only search for a phone number if OpenStreetMap didn't give us one
    if (!phone) {
      // Look for official hidden 'tel:' links
      $('a[href^="tel:"]').each((_, el) => {
        const href = $(el).attr('href');
        if (href && !phone) {
          phone = href.replace('tel:', '').trim();
        }
      });
    }

    // Return the perfectly cleaned data
    return { 
      email: email.toLowerCase() || "", 
      phone: phone || "" 
    };

  } catch (error: any) {
    // If the website is dead, just return what we already have and move on quietly
    console.log(`⚠️ [CRAWLER] Could not reach ${targetUrl} (${error.message})`);
    return { email, phone };
  }
}
