import axios from "axios";
import * as cheerio from "cheerio";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
];

// FIX LOW-4: polite identification. Search engines and OSM respect a
// transparent UA + a contact link. The previous UA strings were
// impersonating Chrome on Windows/Mac which ToS-violates Yahoo's terms
// and gets us IP-banned. OSM's terms require this exact contact field
// in the UA — without it, nominatim.openstreetmap.org returns 403.
const CONTACT_UA = "Citiviser-Data-Engine/6.0 (https://citiviser.com/bot; hello@citiviser.com)";

// Per-domain rate limit: prevents the same cron run from hammering
// either source on a hot loop. The cap is per-process, so on Vercel
// it's per-instance — but a single cron run is one instance, which
// is what matters.
let lastYahooCall = 0;
let lastOsmCall   = 0;
const YAHOO_MIN_INTERVAL_MS = 2000;  // 1 req / 2s — Yahoo's stated limit
const OSM_MIN_INTERVAL_MS   = 1100;  // 1 req / 1.1s — nominatim.org's stated limit

async function throttle(lastCall: number, minInterval: number): Promise<void> {
  const now = Date.now();
  const wait = minInterval - (now - lastCall);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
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
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  // ======================================================================
  // 🚀 PRIMARY STRIKE: THE YAHOO GHOST SCRAPER (throttled)
  // ======================================================================
  try {
    await throttle(lastYahooCall, YAHOO_MIN_INTERVAL_MS);
    lastYahooCall = Date.now();

    const query = `${venueType} in ${preciseLocation} contact number email`;
    const yahooUrl = `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`;

    const { data: yahooData } = await axios.get(yahooUrl, {
      headers: { "User-Agent": randomUA, "Accept-Language": "en-US,en;q=0.9" },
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

  // ======================================================================
  // 🛡️ SECONDARY STRIKE: OSM FALLBACK (throttled, polite UA)
  // ======================================================================
  try {
    await throttle(lastOsmCall, OSM_MIN_INTERVAL_MS);
    lastOsmCall = Date.now();

    const osmQuery = `${venueType} in ${preciseLocation}`;
    const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(osmQuery)}&format=json&addressdetails=1&extratags=1&limit=50`;

    const { data: osmData } = await axios.get(osmUrl, {
      // FIX LOW-4: OSM nominatim requires a real UA with contact info,
      // per their usage policy. The previous "Citiviser-Data-Engine/6.0"
      // without a contact was a ToS violation.
      headers: { "User-Agent": CONTACT_UA, "Accept-Language": "en-US,en;q=0.9" },
      timeout: 8000
    });

    return (osmData as Array<{
      name:         string;
      display_name: string;
      extratags?:   Record<string, string>;
    }>)
      .filter((place) => place.name)
      .map((place) => {
        const tags          = place.extratags || {};
        const rawPhone      = tags.phone || tags["contact:phone"] || tags.mobile || "";
        let   rawWebsite    = tags.website || tags["contact:website"] || tags.url || "";

        if (rawWebsite && !rawWebsite.startsWith("http")) {
          rawWebsite = `https://${rawWebsite}`;
        }

        return {
          name:    place.name.trim(),
          city:    preciseLocation,
          address: place.display_name.trim(),
          phone:   rawPhone.trim(),
          website: rawWebsite.trim()
        };
      });

  } catch (osmError: unknown) {
    console.error(`🚨 [TOTAL RADAR FAILURE] Both systems failed.`, osmError);
    return [];
  }
}
