import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractEmailDynamically } from "@/automation/extractContacts";

export async function GET(request: Request) {
  // Security check to ensure only Vercel can trigger this
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const targetCity = "Delhi"; 
  let extractedCount = 0;

  // 1. DISCOVER
  const venues = await discoverVenuesDynamically(targetCity, "Banquet Hall");

  // 2. PROCESS (Process 10 venues per run)
  const targetVenues = venues.slice(0, 10); 

  for (const venue of targetVenues) {
    // 3. EXTRACT 
    // Note: We use a mock URL until the Places API provides the real website
    const mockWebsiteUrl = `https://www.google.com/search?q=${encodeURIComponent(venue.name)}`; 
    const email = await extractEmailDynamically(mockWebsiteUrl);

    if (email) {
      extractedCount++;
      // Later, we will add the Firebase storage logic here!
      console.log(`Found email for ${venue.name}: ${email}`);
    }
  }

  return NextResponse.json({ 
    status: "Lead Pipeline Executed (No Emails Sent)", 
    city: targetCity, 
    venuesFound: venues.length, 
    emailsExtracted: extractedCount 
  });
}
