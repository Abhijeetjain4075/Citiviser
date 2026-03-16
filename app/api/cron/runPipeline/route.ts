import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractEmailDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

export async function GET(request: Request) {
  // Security lock (Will only run if the secret matches)
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const targetCity = "Delhi"; 
  let savedCount = 0;

  // 1. DISCOVER (Free OpenStreetMap Radar)
  const venues = await discoverVenuesDynamically(targetCity, "Banquet Hall");
  const targetVenues = venues.slice(0, 10); 

  for (const venue of targetVenues) {
    // 2. EXTRACT
    const mockWebsiteUrl = `https://www.google.com/search?q=${encodeURIComponent(venue.name)}`; 
    const email = await extractEmailDynamically(mockWebsiteUrl);

    // 3. STORE IN GOOGLE SHEETS
    const wasSaved = await saveLeadToSheet({
      name: venue.name,
      city: venue.city,
      address: venue.address,
      email: email || "No email found"
    });

    if (wasSaved) savedCount++;
  }

  return NextResponse.json({ 
    status: "Lead Pipeline Executed", 
    city: targetCity, 
    venuesFound: venues.length, 
    leadsSavedToSheets: savedCount 
  });
}
