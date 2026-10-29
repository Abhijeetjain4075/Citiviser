import axios from "axios";
import * as cheerio from "cheerio";

// Transparent identity; never impersonate a consumer browser.
const CITIVISER_UA = "Citiviser-Data-Engine/6.0 (https://citiviser.com/bot; hello@citiviser.com)";

// Serialize requests within a warm serverless instance. A shared timestamp
// alone is not a lock: concurrent callers can all pass the same throttle check.
let lastYahooCall = 0;
let yahooQueue: Promise<void> = Promise.resolve();
const YAHOO_MIN_INTERVAL_MS = 2000;

async function throttleYahoo(): Promise<void> {
  const previous = yahooQueue;
  let release!: () => void;
  yahooQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    const wait = YAHOO_MIN_INTERVAL_MS - (Date.now() - lastYahooCall);
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastYahooCall = Date.now();
  } finally {
    release();
  }
}

export interface DiscoveredVenue {
  name:    string;
  city:    string;
  address: string;
  phone:   string;
  website: string;
}

export async function discoverVenuesDynamically(
  preciseLocation: string,
  venueType:       string
): Promise<DiscoveredVenue[]> {
  const venues: DiscoveredVenue[] = [];

  // ======================================================================
  // 🚀 PRIMARY STRIKE: THE YAHOO GHOST SCRAPER (throttled)
  // ======================================================================
  try {
    await throttleYahoo();

    const query = `${venueType} in ${preciseLocation} contact number email`;
    const yahooUrl = `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`;

    const { data: yahooData } = await axios.get(yahooUrl, {
      headers: { "User-Agent": CITIVISER_UA, "Accept-Language": "en-US,en;q=0.9" },
      timeout: 8000
    });

    const $ = cheerio.load(yahooData);

    $('div.algo').each((_i: number, el: cheerio.Element) => {
      const titleElement   = $(el).find('h3 a');
      const snippetElement = $(el).find('.compText, .fz-ms');

      const rawUrl  = titleElement.attr('href') || "";
      let   title   = titleElement.text().trim();
      const snippet = snippetElement.text().trim();

      title = title.split('-')[0].split('|')[0].trim();

      let finalUrl = rawUrl;
      if (rawUrl.includes('RU=')) {
        try {
          const urlMatch = rawUrl.match(/RU=([^/]+)/);
          if (urlMatch) finalUrl = decodeURIComponent(urlMatch[1]);
        } catch { /* keep rawUrl */ }
      }

      if (title && title.length > 3) {
        const indianPhoneMatch = snippet.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
        const phone = indianPhoneMatch ? indianPhoneMatch[0].trim() : "";

        venues.push({
          name:    title,
          city:    preciseLocation,
          address: preciseLocation,
          phone,
          website: finalUrl
        });
      }
    });

    if (venues.length > 0) {
      return venues;
    }

  } catch (error: unknown) {
    console.warn(`⚠️ [YAHOO BLOCKED] Search engine firewall triggered.`, error);
  }

  // Nominatim is intentionally not used as a recurring discovery fallback.
  // Its public service policy prohibits systematic area-wide POI harvesting;
  // serial throttling alone would not make this scheduled crawl compliant.
  // Use an authorized/licensed discovery API before adding another provider.
  if (venues.length === 0) {
    console.warn("[discovery] No search results; no Nominatim fallback was attempted.");
  }
  return venues;
}
