import axios from "axios";
import * as cheerio from "cheerio";

const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
];

export async function discoverVenuesDynamically(preciseLocation: string, venueType: string) {
  const venues: any[] = [];
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  // ======================================================================
  // 🚀 PRIMARY STRIKE: THE YAHOO GHOST SCRAPER (100% UNRESTRICTED)
  // ======================================================================
  try {
    const query = `${venueType} in ${preciseLocation} contact number email`;
    const yahooUrl = `https://search.yahoo.com/search?p=${encodeURIComponent(query)}`;
    
    const { data: yahooData } = await axios.get(yahooUrl, {
      headers: { "User-Agent": randomUA, "Accept-Language": "en-US,en;q=0.9" },
      timeout: 8000
    });

    const $ = cheerio.load(yahooData);

    $('div.algo').each((_: any, el: any) => {
      const titleElement = $(el).find('h3 a');
      const snippetElement = $(el).find('.compText, .fz-ms');
      
      const rawUrl = titleElement.attr('href') || "";
      let title = titleElement.text().trim();
      const snippet = snippetElement.text().trim();

      title = title.split('-')[0].split('|')[0].trim();

      let finalUrl = rawUrl;
      if (rawUrl.includes('RU=')) {
        try {
          const urlMatch = rawUrl.match(/RU=([^/]+)/);
          if (urlMatch) finalUrl = decodeURIComponent(urlMatch[1]);
        } catch(e) {}
      }

      // 🔓 NO BLOCKS: If we found a title and a link, take it!
      if (title && title.length > 3) {
         let phone = "";
         const indianPhoneMatch = snippet.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
         if (indianPhoneMatch) phone = indianPhoneMatch[0].trim();

         venues.push({
           name: title,
           city: preciseLocation,
           address: preciseLocation, 
           phone: phone,
           website: finalUrl
         });
      }
    });

    if (venues.length > 0) {
      return venues;
    }

  } catch (error: any) {
    console.warn(`⚠️ [YAHOO BLOCKED] Search engine firewall triggered.`);
  }

  // ======================================================================
  // 🛡️ SECONDARY STRIKE: OSM FALLBACK (100% UNRESTRICTED)
  // ======================================================================
  try {
    const osmQuery = `${venueType} in ${preciseLocation}`;
    const osmUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(osmQuery)}&format=json&addressdetails=1&extratags=1&limit=50`;

    const { data: osmData } = await axios.get(osmUrl, {
      headers: { "User-Agent": "Citiviser-Data-Engine/6.0", "Accept-Language": "en-US,en;q=0.9" },
      timeout: 8000
    });

    return osmData
      .filter((place: any) => place.name)
      .map((place: any) => {
        const tags = place.extratags || {};
        const rawPhone = tags.phone || tags["contact:phone"] || tags.mobile || "";
        let rawWebsite = tags.website || tags["contact:website"] || tags.url || "";

        if (rawWebsite && !rawWebsite.startsWith("http")) {
          rawWebsite = `https://${rawWebsite}`;
        }

        // 🔓 NO BLOCKS: Returning whatever dirty URL the map gives us!
        return {
          name: place.name.trim(),
          city: preciseLocation,
          address: place.display_name.trim(),
          phone: rawPhone.trim(),
          website: rawWebsite.trim()
        };
      });

  } catch (osmError: any) {
    console.error(`🚨 [TOTAL RADAR FAILURE] Both systems failed.`);
    return [];
  }
}
