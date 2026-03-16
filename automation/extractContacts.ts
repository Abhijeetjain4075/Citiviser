import axios from "axios";
import * as cheerio from "cheerio";
import https from "https";

// 🦸‍♂️ SUPERPOWER 1: The Invisibility Cloak (Rotating Fake Browsers)
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36"
];

export async function extractContactsDynamically(url: string | null, existingPhone: string) {
  let email = "";
  let phone = existingPhone;

  if (!url || url.includes("google.com") || url.includes("facebook.com") || url.trim() === "") {
    return { email, phone };
  }

  const targetUrl = url.startsWith("http") ? url : `http://${url}`;
  const httpsAgent = new https.Agent({ rejectUnauthorized: false }); // Bypass expired SSLs
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)]; // Pick a fake identity

  try {
    // 🚀 PHASE 1: Strike the Homepage
    const { data } = await axios.get(targetUrl, {
      timeout: 6000,
      httpsAgent,
      headers: { "User-Agent": randomUA, "Accept": "text/html" }
    });

    const $ = cheerio.load(data);

    // 🧠 The "Brain" Function: We define the scraping logic once so we can reuse it
    const scrapePageLogic = (html: string, pageDom: cheerio.CheerioAPI) => {
      // Find Email via Mailto
      if (!email) {
        pageDom('a[href^="mailto:"]').each((_, el) => {
          const href = pageDom(el).attr('href');
          if (href) email = href.replace('mailto:', '').split('?')[0].trim();
        });
      }
      // Find Email via Regex (Text Scan)
      if (!email) {
        const emailMatch = html.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.(?!png|jpg|jpeg|gif|webp)[a-zA-Z0-9_-]+)/i);
        if (emailMatch) email = emailMatch[1].trim();
      }

      // 🦸‍♂️ SUPERPOWER 3: The WhatsApp & Phone Sniper
      if (!phone || phone === "No Phone Found") {
        // Look for standard tel: links
        pageDom('a[href^="tel:"]').each((_, el) => {
          const href = pageDom(el).attr('href');
          if (href && !phone) phone = href.replace('tel:', '').trim();
        });
        
        // Hunt for direct WhatsApp API links!
        pageDom('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"]').each((_, el) => {
          const href = pageDom(el).attr('href');
          if (href) {
            const waMatch = href.match(/\d{10,12}/); // Grab the 10-12 digit number inside the link
            if (waMatch) phone = waMatch[0];
          }
        });
      }
    };

    // Run the brain on the Homepage
    scrapePageLogic(data, $);

    // 🦸‍♂️ SUPERPOWER 2: The Deep-Web Crawler
    // If the homepage failed to give us an email, hunt for the "Contact Us" page!
    if (!email || !phone) {
      let contactPageUrl = "";
      
      $('a').each((_, el) => {
        const href = $(el).attr('href');
        const text = $(el).text().toLowerCase();
        
        // Did we find a link that says "Contact" or "About"?
        if (href && (text.includes("contact") || href.includes("contact") || text.includes("about"))) {
          if (href.startsWith("http")) {
            contactPageUrl = href;
          } else {
            // It's a relative link (like /contact-us), so we rebuild the full URL
            contactPageUrl = new URL(href, targetUrl).toString();
          }
        }
      });

      // If we found a Contact page, launch a second strike!
      if (contactPageUrl) {
        try {
          const contactData = await axios.get(contactPageUrl, {
            timeout: 5000,
            httpsAgent,
            headers: { "User-Agent": randomUA }
          });
          // Run the brain on the Contact Page
          scrapePageLogic(contactData.data, cheerio.load(contactData.data));
        } catch (subError) {
          // If the sub-page crashes, ignore it and move on quietly
        }
      }
    }

    // Return the absolute best data we could find
    return { 
      email: email.toLowerCase() || "", 
      phone: phone || "" 
    };

  } catch (error: any) {
    // If the whole website is dead, just return the OSM data
    return { email, phone };
  }
}
