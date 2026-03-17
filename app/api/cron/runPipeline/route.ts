import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractContactsDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

export const maxDuration = 60; 
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    const DELHI_NEIGHBORHOODS = [
      "Aerocity", "Mahipalpur", "Paharganj", "Karol Bagh", "Connaught Place",
      "Chhatarpur", "Hauz Khas", "Saket", "Vasant Kunj", "Mehrauli", "Greater Kailash", 
      "Lajpat Nagar", "South Extension", "Okhla", "Kalkaji", "Malviya Nagar", "Safdarjung", "Green Park",
      "Janakpuri", "Rajouri Garden", "Punjabi Bagh", "Paschim Vihar", "Dwarka", 
      "Uttam Nagar", "Patel Nagar", "Kirti Nagar", "Hari Nagar",
      "Rohini", "Pitampura", "Shalimar Bagh", "Model Town", "Civil Lines", 
      "Kamla Nagar", "Mukherjee Nagar", "Ashok Vihar",
      "Laxmi Nagar", "Mayur Vihar", "Preet Vihar", "Shahdara", "Anand Vihar", "Patparganj",
      "Chandni Chowk", "Daryaganj", "Rajendra Place", "Chanakyapuri", "Lodhi Colony"
    ];
    
    const venueTypes = [
      "Hotel", "Resort", "Motel", "Inn", "Lodge", "Guest House", "Boutique Hotel", "Heritage Hotel", "Transit Hotel",
      "Service Apartment", "Serviced Apartment", "Rental Room", "Homestay", "Villa", "Bed and Breakfast", "B&B", "Vacation Rental", "Hostel", "Backpacker Hostel", "PG", "Paying Guest", "Cabin", "Dharamshala", "Ashram",
      "Banquet Hall", "Marriage Palace", "Event Venue", "Convention Center", "Conference Center", "Exhibition Center", "Auditorium",
      "Farmhouse", "Party Hall", "Wedding Venue", "Club House", "Community Hall", "Seminar Hall", "Open Air Venue", "Party Lawn", "Marriage Lawn", "Tent House"
    ];

    const randomNeighborhood = DELHI_NEIGHBORHOODS[Math.floor(Math.random() * DELHI_NEIGHBORHOODS.length)];
    const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];
    const preciseLocation = `${randomNeighborhood}, Delhi`;

    console.log(`🚀 [DELHI HYPER-SCAN] Hunting for ${randomVenueType}s in ${preciseLocation}...`);

    const venues = await discoverVenuesDynamically(preciseLocation, randomVenueType);
    const targetVenues = venues.slice(0, 50); 
    
    if (targetVenues.length === 0) {
      return NextResponse.json({ status: "No Venues Found", locationScanned: preciseLocation, venuesFound: 0 });
    }

    let savedCount = 0;

    // 🛑 THE JUNK URL ASSASSIN: List of aggregator/social sites that ruin the scraper
    const junkDomains = [
      "facebook.com", "instagram.com", "justdial.com", "makemytrip.com", "booking.com", 
      "agoda.com", "oyorooms.com", "tripadvisor.com", "goibibo.com", "twitter.com", 
      "linkedin.com", "youtube.com", "sulekha.com", "indiamart.com", "magicbricks.com", 
      "99acres.com", "housing.com", "wikipedia.org", "fabhotels.com", "treebo.com"
    ];

    const BATCH_SIZE = 5;
    for (let i = 0; i < targetVenues.length; i += BATCH_SIZE) {
      const batch = targetVenues.slice(i, i + BATCH_SIZE);
      
      const batchPromises = batch.map(async (venue: any) => {
        try {
          if (!venue || !venue.name) return;

          // 🔪 ASSASSIN LOGIC: Check if the website is a fake/junk link
          let safeWebsite = venue.website || "";
          const isJunk = junkDomains.some(domain => safeWebsite.toLowerCase().includes(domain));
          
          if (isJunk) {
            safeWebsite = ""; // Nuke the fake website instantly
          }

          // Only send the scraper if the website survived the assassin
          const contacts = await extractContactsDynamically(safeWebsite, venue.phone);

          const finalEmail = contacts.email ? contacts.email : "No Email Found";
          const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
          
          // 🔍 SMART FALLBACK: Generate the Google Link if it had no website OR a junk website
          let finalWebsite = safeWebsite;
          if (!finalWebsite || finalWebsite.trim() === "") {
             const safeName = venue.name.substring(0, 60); 
             // Highly targeted search query to find their exact contact info
             const searchQuery = encodeURIComponent(`${safeName} ${preciseLocation} official contact number`);
             finalWebsite = `https://www.google.com/search?q=${searchQuery}`;
          }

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
      
