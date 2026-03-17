import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractContactsDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

// 🛑 SUPERPOWER 1: TIME DILATION. Unlocks Vercel's maximum 60-second execution time!
export const maxDuration = 60; 
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.warn("🚨 [SECURITY] Unauthorized access blocked.");
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // 🗺️ THE OMNI-DELHI MATRIX: Every corner, district, and hub in Delhi
    const DELHI_NEIGHBORHOODS = [
      // The Stay Hubs
      "Aerocity", "Mahipalpur", "Paharganj", "Karol Bagh", "Connaught Place",
      // South Delhi
      "Chhatarpur", "Hauz Khas", "Saket", "Vasant Kunj", "Mehrauli", "Greater Kailash", 
      "Lajpat Nagar", "South Extension", "Okhla", "Kalkaji", "Malviya Nagar", "Safdarjung", "Green Park",
      // West Delhi
      "Janakpuri", "Rajouri Garden", "Punjabi Bagh", "Paschim Vihar", "Dwarka", 
      "Uttam Nagar", "Patel Nagar", "Kirti Nagar", "Hari Nagar",
      // North Delhi
      "Rohini", "Pitampura", "Shalimar Bagh", "Model Town", "Civil Lines", 
      "Kamla Nagar", "Mukherjee Nagar", "Ashok Vihar",
      // East Delhi
      "Laxmi Nagar", "Mayur Vihar", "Preet Vihar", "Shahdara", "Anand Vihar", "Patparganj",
      // Central & Old Delhi
      "Chandni Chowk", "Daryaganj", "Rajendra Place", "Chanakyapuri", "Lodhi Colony"
    ];
    
    // 🏨 THE ABSOLUTE CITIVISER DICTIONARY: Every Stay & Event Space
    const venueTypes = [
      // 🛏️ Traditional & Luxury Stays
      "Hotel", "Resort", "Motel", "Inn", "Lodge", "Guest House", "Boutique Hotel", "Heritage Hotel", "Transit Hotel",
      // 🏠 Rentals & Alternative Stays
      "Service Apartment", "Serviced Apartment", "Rental Room", "Homestay", "Villa", "Bed and Breakfast", "B&B", "Vacation Rental", "Hostel", "Backpacker Hostel", "PG", "Paying Guest", "Cabin", "Dharamshala", "Ashram",
      // 🎉 Massive Event Venues
      "Banquet Hall", "Marriage Palace", "Event Venue", "Convention Center", "Conference Center", "Exhibition Center", "Auditorium",
      // 🎪 Outdoor & Niche Event Spaces
      "Farmhouse", "Party Hall", "Wedding Venue", "Club House", "Community Hall", "Seminar Hall", "Open Air Venue", "Party Lawn", "Marriage Lawn", "Tent House"
    ];

    // 🎡 Spin the Delhi Roulette Wheel
    const randomNeighborhood = DELHI_NEIGHBORHOODS[Math.floor(Math.random() * DELHI_NEIGHBORHOODS.length)];
    const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

    // Lock the radar strictly to Delhi
    const preciseLocation = `${randomNeighborhood}, Delhi`;

    console.log(`🚀 [DELHI HYPER-SCAN START] Hunting for ${randomVenueType}s in ${preciseLocation}...`);

    // 📡 RADAR PING
    const venues = await discoverVenuesDynamically(preciseLocation, randomVenueType);
    
    // 📈 SUPERPOWER 3: Max Yield (50 venues per minute)
    const targetVenues = venues.slice(0, 50); 
    
    if (targetVenues.length === 0) {
      return NextResponse.json({ status: "No Venues Found", locationScanned: preciseLocation, venuesFound: 0 });
    }

    let savedCount = 0;

    // 🦾 SUPERPOWER 2: RAM CHUNKING (Batches of 5 to protect server memory)
    const BATCH_SIZE = 5;
    for (let i = 0; i < targetVenues.length; i += BATCH_SIZE) {
      const batch = targetVenues.slice(i, i + BATCH_SIZE);
      
      const batchPromises = batch.map(async (venue: any) => {
        try {
          // 🛡️ Self-Healing: If the venue is corrupted, skip it instantly
          if (!venue || !venue.name) return;

          const contacts = await extractContactsDynamically(venue.website, venue.phone);

          // 🧼 Normalize the data securely
          const finalEmail = contacts.email ? contacts.email : "No Email Found";
          const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
          
          // 🔍 SMART FALLBACK: Generate the Google Link
          let finalWebsite = venue.website;
          if (!finalWebsite || finalWebsite === "No Website" || finalWebsite.trim() === "") {
             const safeName = venue.name.substring(0, 60); 
             const searchQuery = encodeURIComponent(`${safeName} ${preciseLocation} contact number`);
             finalWebsite = `https://www.google.com/search?q=${searchQuery}`;
          }

          // 📦 Secure Dispatch to Google Sheets
          const wasSaved = await saveLeadToSheet({
            name: venue.name,
            city: preciseLocation, 
            address: venue.address,
            email: finalEmail,
            phone: finalPhone,
            website: finalWebsite
          });

          if (wasSaved) savedCount++;
        } catch (error: any) {
          console.error(`⚠️ Skip ${venue?.name || "Unknown Venue"}`);
        }
      });

      // Wait for the squad of 5 to finish before sending the next squad
      await Promise.allSettled(batchPromises);
    }

    return NextResponse.json({ 
      status: "Delhi-Only Pipeline Executed", 
      locationScanned: preciseLocation, 
      typeScanned: randomVenueType,
      venuesProcessed: targetVenues.length, 
      leadsSaved: savedCount 
    });

  } catch (error: any) {
    return NextResponse.json({ error: "Pipeline Crashed", details: error.message }, { status: 500 });
  }
}
