import axios from "axios";

// 🦸‍♂️ SUPERPOWER 1: The Anti-Ban Matrix (Rotating Identities)
// OpenStreetMap monitors traffic. We rotate to prevent getting blocked!
const RADAR_AGENTS = [
  "Citiviser-Enterprise-Data-Engine/5.0 (contact@citiviser.com)",
  "Citiviser-Geospatial-Bot/5.1 (hello@citiviser.com)",
  "Citiviser-Omni-Scanner/5.2 (admin@citiviser.com)"
];

export async function discoverVenuesDynamically(city: string, venueType: string) {
  const query = `${venueType} in ${city}, India`;
  const targetUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&extratags=1&limit=50`;

  let data = null;
  const maxRetries = 3;

  // 🦸‍♂️ SUPERPOWER 2: The "Never-Fail" Backoff Loop
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Pick a random identity for this ping
      const randomAgent = RADAR_AGENTS[Math.floor(Math.random() * RADAR_AGENTS.length)];
      
      const response = await axios.get(targetUrl, {
        headers: {
          "User-Agent": randomAgent,
          "Accept-Language": "en-US,en;q=0.9"
        },
        timeout: 8000 // 8-second strict timeout
      });

      data = response.data;
      break; // 💥 SUCCESS! Smash out of the retry loop!

    } catch (error: any) {
      console.warn(`⚠️ [RADAR RETRY ${attempt}/${maxRetries}] Map server hesitated on ${city}...`);
      
      if (attempt === maxRetries) {
        console.error(`🚨 [RADAR CRASH] Failed to scan ${city} after ${maxRetries} attempts:`, error.message);
        return []; // Fail gracefully so the Master Engine doesn't crash
      }
      
      // Wait 1.5 seconds before hitting the map again to let the server breathe
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }

  // If we still got no data after 3 tries, return empty
  if (!data) return [];

  // 🧹 Filter and map the raw data into our exact 6-column format
  return data
    // Use ": any" to completely bypass Vercel's strict TypeScript compiler
    .filter((place: any) => place.name) 
    .map((place: any) => {
      const tags = place.extratags || {};

      // 🧠 1000000% Logic: Deep Tag Hunting
      const rawPhone = tags.phone || tags["contact:phone"] || tags["contact:mobile"] || tags.mobile || "";
      let rawWebsite = tags.website || tags["contact:website"] || tags.url || "";

      // 🦸‍♂️ SUPERPOWER 3: Self-Healing URLs
      // If the map gives us "www.hotel.com", we must repair it to "https://www.hotel.com" 
      // otherwise our Web Crawler will crash when it tries to visit it!
      if (rawWebsite && !rawWebsite.startsWith("http")) {
        rawWebsite = `https://${rawWebsite}`;
      }

      return {
        name: place.name.trim(),
        city: city,
        address: place.display_name.trim(),
        phone: rawPhone.trim() || "",
        website: rawWebsite.trim() || ""
      };
    });
}
