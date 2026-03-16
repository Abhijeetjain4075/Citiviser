import axios from "axios";

// This function pulls LIVE venues from OpenStreetMap (100% Free, No API Keys)
export async function discoverVenuesDynamically(city: string, venueType: string) {
  const query = `${venueType} in ${city}, India`;
  
  try {
    // We use the Nominatim Search API. It requires zero authentication.
    const { data } = await axios.get(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&addressdetails=1&limit=15`,
      {
        headers: {
          // Open-source rules: We just have to tell them who is searching
          "User-Agent": "Citiviser-Venue-Discovery-Bot/1.0"
        }
      }
    );

    // Map the raw Open-Source data into our Citiviser format
    return data
      .filter((place: any) => place.name) // Only keep results that actually have a name
      .map((place: any) => ({
        name: place.name,
        city: city,
        address: place.display_name,
        rating: "New", // OpenStreetMap doesn't do star ratings, so we default to New
        placeId: place.place_id.toString() 
      }));

  } catch (error) {
    console.error(`🚨 OSM Radar failed for ${city}:`, error);
    return [];
  }
}
