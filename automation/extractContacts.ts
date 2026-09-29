import * as cheerio from "cheerio";
import { safeFetchHtml } from "@/lib/safeUrl";

const MAX_CONTENT_BYTES = 512 * 1024;

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
];

export async function extractContactsDynamically(url: string | null, existingPhone: string) {
  let email = "";
  let phone = existingPhone;

  if (!url || url.trim() === "") return { email, phone };

  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
  const fetchOptions = {
    timeoutMs: 6_000,
    maxContentBytes: MAX_CONTENT_BYTES,
    maxRedirects: 2,
    headers: { "User-Agent": randomUA },
  };

  try {
    const { data, url: targetUrl } = await safeFetchHtml(url, fetchOptions);
    const $ = cheerio.load(data);
    const fullText = $("body").text();

    type ContactDom = ReturnType<typeof cheerio.load>;
    const scrapePageLogic = (html: string, pageDom: ContactDom) => {
      if (!email) {
        pageDom('a[href^="mailto:"]').each((_: number, el: cheerio.Element) => {
          const href = pageDom(el).attr("href");
          if (href) email = href.replace(/^mailto:/i, "").split("?")[0].trim();
        });
      }
      if (!email) {
        const emailMatch = html.match(/([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.(?!png|jpg|jpeg|gif|webp)[a-zA-Z0-9_-]+)/i);
        if (emailMatch) email = emailMatch[1].trim();
      }

      if (!phone || phone === "No Phone Found") {
        pageDom('a[href^="tel:"]').each((_: number, el: cheerio.Element) => {
          const href = pageDom(el).attr("href");
          if (href && !phone) phone = href.replace(/^tel:/i, "").trim();
        });

        pageDom('a[href*="wa.me/"], a[href*="api.whatsapp.com/send"]').each((_: number, el: cheerio.Element) => {
          const href = pageDom(el).attr("href");
          if (href) {
            const waMatch = href.match(/\d{10,12}/);
            if (waMatch) phone = waMatch[0];
          }
        });

        if (!phone || phone === "No Phone Found") {
          const indianPhoneMatch = fullText.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
          if (indianPhoneMatch) phone = indianPhoneMatch[0].trim();
        }
      }
    };

    scrapePageLogic(data, $);

    if (!email || !phone) {
      let contactPageUrl = "";
      $("a").each((_: number, el: cheerio.Element) => {
        const href = $(el).attr("href");
        const text = $(el).text().toLowerCase();
        if (href && (text.includes("contact") || href.toLowerCase().includes("contact") || text.includes("about"))) {
          try {
            contactPageUrl = new URL(href, targetUrl).toString();
          } catch {
            // Ignore malformed links; the safe fetcher validates the selected URL again.
          }
        }
      });

      if (contactPageUrl) {
        try {
          const { data: contactData } = await safeFetchHtml(contactPageUrl, {
            ...fetchOptions,
            timeoutMs: 5_000,
          });
          scrapePageLogic(contactData, cheerio.load(contactData));
        } catch {
          // External contact pages are optional; a blocked or unavailable target is ignored.
        }
      }
    }

    return { email: email.toLowerCase() || "", phone: phone || "" };
  } catch {
    return { email, phone };
  }
}
