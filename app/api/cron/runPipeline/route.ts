import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractEmailDynamically } from "@/automation/extractContacts";
import { sendDynamicEmail } from "@/automation/sendEmails";
// import { saveLead } from "@/automation/saveToSheets";

export async function GET(request: Request) {
  // Security check to ensure only Vercel can trigger this URL
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 1. DYNAMIC INPUT: In a real system, fetch the 'Next City' from your database.
  // For this example, we'll use Delhi.
  const targetCity = "Delhi"; 
  let successCount = 0;

  // 2. DISCOVER
  const venues = await discoverVenuesDynamically(targetCity, "Farmhouse");

  // 3. PROCESS (Limit to 5 per run to protect your Gmail reputation)
  const targetVenues = venues.slice(0, 5); 

  for (const venue of targetVenues) {
    // 4. EXTRACT
    // (Note: You'd need a secondary Google Places call to get the venue's actual website URL using venue.placeId)
    const mockWebsiteUrl = `https://www.google.com/search?q=${venue.name}`; // Placeholder
    const email = await extractEmailDynamically(mockWebsiteUrl);

    if (email) {
      // 5. STORE
      // await saveLead({ ...venue, email, status: "Contacted" });

      // 6. OUTREACH
      const sent = await sendDynamicEmail(email, venue.name);
      if (sent) successCount++;
    }
  }

  return NextResponse.json({ 
    status: "Pipeline Executed", 
    city: targetCity, 
    venuesFound: venues.length, 
    emailsSent: successCount 
  });
}

