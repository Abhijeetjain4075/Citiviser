import axios from "axios";
import * as cheerio from "cheerio";

// 🦸‍♂️ SUPERPOWER 1: Ghost Identities
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36"
];

export async function discoverVenuesDynamically(preciseLocation: string, venueType: string) {
  // 🧠 The Ghost Query: We ask the search engine specifically for the official site!
  const query = `${venueType} in ${preciseLocation} official website contact`;
  
  // We use the HTML-only version of DuckDuckGo. No JavaScript, no tracking, super fast to scrape.
  const targetUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  
  const randomUA = USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];

  try {
    const { data } = await axios.get(targetUrl, {
      headers: {
        "User-Agent": randomUA,
        "Accept-Language": "en-US,en;q=0.9"
      },
      timeout: 10000 // 10-second wait time
    });

    const $ = cheerio.load(data);
    const venues: any[] = [];

    // 🛑 THE JUNK ASSASSIN LIST
    const junkDomains = [
      "justdial", "makemytrip", "oyorooms", "agoda", "booking", "tripadvisor", 
      "facebook", "instagram", "sulekha", "indiamart", "magicbricks", "99acres", 
      "housing", "wikipedia", "fabhotels", "treebo", "lbb", "wedmegood", 
      "weddingwire", "sloshout", "venuelook", "easemytrip", "goibibo"
    ];

    // 🕵️‍♂️ Loop through the search engine results
    $('.result').each((_: any, el: any) => {
      const titleElement = $(el).find('.result__title a');
      const snippetElement = $(el).find('.result__snippet');
      
      let rawUrl = titleElement.attr('href') || "";
      let title = titleElement.text().trim();
      const snippet = snippetElement.text().trim();

      // Clean up the venue name (Remove SEO spam like "Hotel XYZ - Best Price in Delhi")
      title = title.split('-')[0].split('|')[0].trim();

      // Decode DuckDuckGo's hidden redirect URLs to get the real website link
      let finalUrl = rawUrl;
      if (rawUrl.includes('uddg=')) {
        try {
          const urlParams = new URLSearchParams(rawUrl.split('?')[1]);
          finalUrl = decodeURIComponent(urlParams.get('uddg') || rawUrl);
        } catch(e) {}
      }

      // 🔪 Did the search engine give us a JustDial or OYO link?
      const isJunk = junkDomains.some(domain => finalUrl.toLowerCase().includes(domain));

      // If it has a real name, and it's NOT a junk directory site...
      if (title && !isJunk && title.length > 3) {
         
         // 🇮🇳 SNIPER: Scan the search snippet text for an Indian Phone Number!
         let phone = "";
         const indianPhoneMatch = snippet.match(/(?:(?:\+|0{0,2})91[\-\s]?)?[6789]\d{9}/);
         if (indianPhoneMatch) phone = indianPhoneMatch[0].trim();

         venues.push({
           name: title,
           city: preciseLocation,
           address: preciseLocation, 
           phone: phone, // We might already have the phone before the web crawler even starts!
           website: finalUrl
         });
      }
    });

    return venues;

  } catch (error: any) {
    console.warn(`⚠️ [GHOST RADAR] Search Engine hesitated:`, error.message);
    return []; // Return empty array so we don't crash
  }
}

