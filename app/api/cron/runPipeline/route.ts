import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractEmailDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

export async function GET(request: Request) {
  // Security lock
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 🌍 Wheel 1: The City Roulette
  const indianCities = [
    "Delhi", "Mumbai", "Bangalore", "Hyderabad", "Chennai", 
    "Kolkata", "Pune", "Ahmedabad", "Jaipur", "Surat", 
    "Lucknow", "Kanpur", "Nagpur", "Indore", "Thane", 
    "Bhopal", "Visakhapatnam", "Patna", "Vadodara", "Agra",
    "Udaipur", "Goa", "Kochi", "Chandigarh", "Mysore"
  ];
  
  // 🏨 Wheel 2: The Venue Type Roulette
  const venueTypes = [
    "Banquet Hall", "Hotel", "Resort", "Event Venue", 
    "Convention Center", "Guest House", "Party Hall", 
    "Marriage Palace", "Farmhouse", "Lodge", "Hostel"
  ];
  
  // Spin the wheels!
  const randomCity = indianCities[Math.floor(Math.random() * indianCities.length)];
  const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

  let savedCount = 0;

  // 1. DISCOVER (Free OpenStreetMap Radar)
  const venues = await discoverVenuesDynamically(randomCity, randomVenueType);
  
  // Process up to 15 venues per run
  const targetVenues = venues.slice(0, 15); 

  for (const venue of targetVenues) {
    // 2. EXTRACT (Still using mock URL since OSM rarely provides websites)
    const mockWebsiteUrl = `https://www.google.com/search?q=${encodeURIComponent(venue.name + " " + randomCity)}`; 
    const email = await extractEmailDynamically(mockWebsiteUrl);

    // 3. STORE IN GOOGLE SHEETS
    const wasSaved = await saveLeadToSheet({
      name: venue.name,
      city: randomCity, 
      address: venue.address,
      email: email || "Manual check needed"
    });

    if (wasSaved) savedCount++;
  }

  return NextResponse.json({ 
    status: "Lead Pipeline Executed", 
    cityScanned: randomCity, 
    venueTypeScanned: randomVenueType,
    venuesFound: venues.length, 
    leadsSavedToSheets: savedCount 
  });
}
