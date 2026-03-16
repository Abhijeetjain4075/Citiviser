import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractContactsDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

// 🛑 1,000,000% LOGIC: Force Vercel to NEVER cache this route. It must run live every time.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // 🔒 1. ULTIMATE SECURITY: Verify the Vercel Cron Secret
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.warn("🚨 [SECURITY THREAT] Unauthorized access attempt blocked.");
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // 🌍 2. EXPANDED ALL-INDIA ROULETTE WHEEL
    const indianCities = [
      "Delhi", "Mumbai", "Bangalore", "Hyderabad", "Chennai", 
      "Kolkata", "Pune", "Ahmedabad", "Jaipur", "Surat", 
      "Lucknow", "Goa", "Chandigarh", "Kochi", "Udaipur", 
      "Indore", "Agra", "Nagpur", "Bhopal", "Patna", "Thane", "Vadodara"
    ];
    
    const venueTypes = [
      "Banquet Hall", "Hotel", "Resort", "Marriage Palace", 
      "Event Venue", "Convention Center", "Guest House", "Lodge"
    ];

    // Spin the wheel!
    const randomCity = indianCities[Math.floor(Math.random() * indianCities.length)];
    const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

    console.log(`🚀 [ENGINE START] Hunting for ${randomVenueType}s in ${randomCity}...`);

    // 📡 3. DISCOVERY: Trigger the Map Radar
    const venues = await discoverVenuesDynamically(randomCity, randomVenueType);
    
    // Safety Limit: Process 15 at a time to stay safely under Vercel's free-tier timeout
    const targetVenues = venues.slice(0, 15);
    
    if (targetVenues.length === 0) {
      return NextResponse.json({ 
        status: "Completed - No Venues Found on Radar", 
        cityScanned: randomCity, 
        typeScanned: randomVenueType,
        venuesFound: 0 
      });
    }

    let savedCount = 0;

    // ⚡ 4. PARALLEL PROCESSING: Execute all Extractions & Saves at the EXACT same time
    const processingPromises = targetVenues.map(async (venue) => {
      try {
        // 🕷️ Step A: Send the crawler into the website
        const contacts = await extractContactsDynamically(venue.website, venue.phone);

        // 🧼 Step B: Normalize the data for the 6-Column rule
        const finalEmail = contacts.email ? contacts.email : (venue.website ? "Check Website Manually" : "No Email Found");
        const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
        const finalWebsite = venue.website ? venue.website : "No Website";

        // 📦 Step C: Save securely to Google Sheets
        const wasSaved = await saveLeadToSheet({
          name: venue.name,
          city: randomCity,
          address: venue.address,
          email: finalEmail,
          phone: finalPhone,
          website: finalWebsite
        });

        if (wasSaved) savedCount++;
      } catch (venueError: any) {
        // If one single venue fails, log it, but DON'T crash the rest of the batch
        console.error(`⚠️ Failed to process ${venue.name}:`, venueError.message);
      }
    });

    // ⏳ Wait for all parallel tasks to finish processing
    await Promise.allSettled(processingPromises);

    // 🏁 5. FINAL REPORT: Send a clean JSON receipt back to Vercel Logs
    return NextResponse.json({ 
      status: "Master Pipeline Executed Successfully", 
      cityScanned: randomCity, 
      typeScanned: randomVenueType,
      venuesProcessed: targetVenues.length, 
      leadsSaved: savedCount 
    });

  // 🛡️ The Master Shield
  } catch (masterError: any) {
    console.error("💥 [CRITICAL ENGINE FAILURE]", masterError.message);
    return NextResponse.json({ 
      error: "Pipeline Crashed", 
      details: masterError.message 
    }, { status: 500 });
  }
}

