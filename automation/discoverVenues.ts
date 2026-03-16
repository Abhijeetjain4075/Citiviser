import axios from "axios";

export async function discoverVenuesDynamically(city: string, venueType: string) {
  const query = `${venueType} in ${city}, India`;
  
  try {
    const { data } = await axios.get(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&extratags=1&limit=15`,
      {
        headers: { "User-Agent": "Citiviser-Lead-Gen-Bot/2.0" }
      }
    );

    return data
      .filter((place: any) => place.name)
      .map((place: any) => ({
        name: place.name,
        city: city,
        address: place.display_name,
        // Grab phone and website from the map's hidden tags
        phone: place.extratags?.phone || place.extratags?.["contact:phone"] || "",
        website: place.extratags?.website || place.extratags?.["contact:website"] || ""
      }));
  } catch (error) {
    console.error(`🚨 OSM Radar failed for ${city}:`, error);
    return [];
  }
}
