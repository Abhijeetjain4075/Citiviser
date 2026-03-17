import axios from "axios";
import * as cheerio from "cheerio";
import https from "https";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
];

export async function extractContactsDynamically(url: string | null, existingPhone: string) {
  let email = "";
  let phone = existingPhone;

  // 🔓 NO BLOCKS: We only reject it if it's completely empty!
  if (!url || url.trim() === "") {
    return { email, phone };
  }

  const targetUrl = url.startsWith("http") ? url : `https://${url}`;
  const httpsAgent = new https.Agent({ rejectUnauthorized: false });
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  try {
    const { data } = await axios.get(targetUrl, {
      timeout: 6000,
      httpsAgent,
      headers: { "User-Agent": randomUA, "Accept": "text/html" }
    });

    const $ = cheerio.load(data);
    const fullText = $('body').text(); // Grab all raw text on the page

    const scrapePageLogic = (html: string, pageDom: any) => {
      if (!email) {
        pageDom('a[href^="mailto:"]').each((_: any, el: any) => {
          const href = pageDom(el).attr('href');
          if (href) email = href.replace('mailto:', '').split('?')[0].trim();
        });
      }
      if (!email) {
        const emailMatch = html.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.(?!png|jpg|jpeg|gif|webp)[a-zA-Z0-9_-]+)/i);
        if (emailMatch) email = emailMatch[1].trim();
      }

      if (!phone || phone === "No Phone Found") {
        pageDom('a[href^="tel:"]').each((_: any, el: any) => {
          const href = pageDom(el).attr('href');
          if (href && !phone) phone = href.replace('tel:', '').trim();
        });
        
        pageDom('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"]').each((_: any, el: any) => {
          const href = pageDom(el).attr('href');
          if (href) {
            const waMatch = href.match(/\d{10,12}/);
            if (waMatch) phone = waMatch[0];
          }
        });

        // 🇮🇳 THE INDIAN PHONE SNIPER: Scan all raw text for +91 or 10-digit mobile numbers starting with 6,7,8,9
        if (!phone || phone === "No Phone Found") {
           const indianPhoneMatch = fullText.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
           if (indianPhoneMatch) phone = indianPhoneMatch[0].trim();
        }
      }
    };

    scrapePageLogic(data, $);

    if (!email || !phone) {
      let contactPageUrl = "";
      $('a').each((_: any, el: any) => {
        const href = $(el).attr('href');
        const text = $(el).text().toLowerCase();
        if (href && (text.includes("contact") || href.includes("contact") || text.includes("about"))) {
          if (href.startsWith("http")) {
            contactPageUrl = href;
          } else {
            contactPageUrl = new URL(href, targetUrl).toString();
          }
        }
      });

      if (contactPageUrl) {
        try {
          const contactData = await axios.get(contactPageUrl, { timeout: 5000, httpsAgent, headers: { "User-Agent": randomUA } });
          scrapePageLogic(contactData.data, cheerio.load(contactData.data));
        } catch (subError) {}
      }
    }

    return { email: email.toLowerCase() || "", phone: phone || "" };

  } catch (error: any) {
    return { email, phone };
  }
}

