import axios from "axios";

export async function discoverVenuesDynamically(city: string, venueType: string) {
  const query = `${venueType} in ${city}, India`;
  
  try {
    const { data } = await axios.get(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&extratags=1&limit=15`,
      {
        headers: {
          // Nominatim strictly requires a unique User-Agent or they block you
          "User-Agent": "Citiviser-Enterprise-Data-Engine/5.0 (contact@citiviser.com)",
          "Accept-Language": "en-US,en;q=0.9"
        },
        timeout: 8000 // 8-second strict timeout
      }
    );

    // Filter and map the raw data into our exact 6-column format
    return data
      .filter((place: any) => place.name) // Must have a name
      .map((place: any) => {
        const tags = place.extratags || {};

        // 🧠 1000000% Logic: Check all possible map tag variations
        const rawPhone = tags.phone || tags["contact:phone"] || tags["contact:mobile"] || tags.mobile || "";
        const rawWebsite = tags.website || tags["contact:website"] || tags.url || "";

        return {
          name: place.name.trim(),
          city: city,
          address: place.display_name.trim(),
          phone: rawPhone.trim() || "",
          website: rawWebsite.trim() || ""
        };
      });

  } catch (error: any) {
    console.error(`🚨 [RADAR ERROR] Failed to scan ${city}:`, error.message);
    return []; // Return empty array so the engine doesn't crash
  }
}
