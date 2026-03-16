import axios from "axios";

// This function pulls LIVE venues directly from Google Maps
export async function discoverVenuesDynamically(city: string, venueType: string) {
  const query = `${venueType} in ${city}`;
  const apiKey = process.env.GOOGLE_PLACES_API_KEY; // Dynamic secret
  
  try {
    const { data } = await axios.get(
      `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&key=${apiKey}`
    );

    // Map the raw Google data into our Citiviser format
    return data.results.map((place: any) => ({
      name: place.name,
      city: city,
      address: place.formatted_address,
      rating: place.rating,
      placeId: place.place_id // We use this later to get their website URL
    }));
  } catch (error) {
    console.error(`🚨 Radar failed for ${city}:`, error);
    return [];
  }
}


