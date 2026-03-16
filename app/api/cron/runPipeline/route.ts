import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractEmailDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

export async function GET(request: Request) {
  // Security Lock
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 🌍 The All-India Roulette
  const indianCities = [
    "Delhi", "Mumbai", "Bangalore", "Hyderabad", "Chennai", 
    "Kolkata", "Pune", "Ahmedabad", "Jaipur", "Surat", 
    "Lucknow", "Goa", "Chandigarh", "Kochi", "Udaipur"
  ];
  
  const venueTypes = ["Banquet Hall", "Hotel", "Resort", "Marriage Palace", "Event Venue"];
  
  const randomCity = indianCities[Math.floor(Math.random() * indianCities.length)];
  const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

  let savedCount = 0;

  // 1. DISCOVER
  const venues = await discoverVenuesDynamically(randomCity, randomVenueType);
  const targetVenues = venues.slice(0, 15); 

  for (const venue of targetVenues) {
    // 2. EXTRACT (Only runs if a website was found)
    const email = await extractEmailDynamically(venue.website);

    // 3. STORE
    const wasSaved = await saveLeadToSheet({
      name: venue.name,
      city: randomCity,
      address: venue.address,
      email: email || (venue.website ? "Check Website" : ""),
      phone: venue.phone,
      website: venue.website
    });

    if (wasSaved) savedCount++;
  }

  return NextResponse.json({ 
    status: "V2 Pipeline Executed Successfully", 
    cityScanned: randomCity, 
    venueTypeScanned: randomVenueType,
    venuesFound: venues.length, 
    leadsSaved: savedCount 
  });
}
