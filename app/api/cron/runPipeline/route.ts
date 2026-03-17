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

    // 🗺️ THE INDIA OMNI-MATRIX
    const INDIA_MATRIX: Record<string, string[]> = {
      "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Nellore", "Tirupati", "Kurnool"],
      "Assam": ["Guwahati", "Dibrugarh", "Silchar", "Jorhat"],
      "Bihar": ["Patna", "Gaya", "Bhagalpur", "Muzaffarpur"],
      "Chhattisgarh": ["Raipur", "Bhilai", "Bilaspur"],
      "Goa": ["Panaji", "Margao", "Vasco da Gama", "Mapusa"],
      "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Jamnagar", "Gandhinagar"],
      "Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Rohtak"],
      "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro"],
      "Karnataka": ["Bangalore", "Mysore", "Mangalore", "Hubli", "Belagavi"],
      "Kerala": ["Thiruvananthapuram", "Kochi", "Kozhikode", "Thrissur", "Kollam"],
      "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain"],
      "Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Aurangabad", "Thane", "Navi Mumbai"],
      "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Puri"],
      "Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Mohali"],
      "Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer", "Bikaner"],
      "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem"],
      "Telangana": ["Hyderabad", "Warangal", "Nizamabad"],
      "Uttar Pradesh": ["Lucknow", "Kanpur", "Ghaziabad", "Agra", "Varanasi", "Meerut", "Noida"],
      "Uttarakhand": ["Dehradun", "Haridwar", "Rishikesh", "Nainital"],
      "West Bengal": ["Kolkata", "Asansol", "Siliguri", "Darjeeling"],
      "Union Territories": ["New Delhi", "Chandigarh", "Puducherry", "Srinagar", "Jammu"]
    };
    
    const venueTypes = [
      "Banquet Hall", "Hotel", "Resort", "Marriage Palace", "Event Venue", 
      "Convention Center", "Guest House", "Lodge", "Farmhouse", "Party Hall", 
      "Heritage Hotel", "Luxury Resort", "Wedding Venue", "Conference Center"
    ];

    const states = Object.keys(INDIA_MATRIX);
    const randomState = states[Math.floor(Math.random() * states.length)];
    const citiesInState = INDIA_MATRIX[randomState];
    const randomCity = citiesInState[Math.floor(Math.random() * citiesInState.length)];
    const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

    const preciseLocation = `${randomCity}, ${randomState}`;

    console.log(`🚀 [GOD MODE START] Hunting for ${randomVenueType}s in ${preciseLocation}...`);

    // 📡 RADAR PING
    const venues = await discoverVenuesDynamically(preciseLocation, randomVenueType);
    
    // 📈 SUPERPOWER 3: Max Yield! We take up to 50 venues now instead of 15!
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
          const contacts = await extractContactsDynamically(venue.website, venue.phone);

          const finalEmail = contacts.email ? contacts.email : (venue.website ? "Check Website Manually" : "No Email Found");
          const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
          const finalWebsite = venue.website ? venue.website : "No Website";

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
          console.error(`⚠️ Skip ${venue.name}`);
        }
      });

      // Wait for the squad of 5 to finish before sending the next squad!
      await Promise.allSettled(batchPromises);
    }

    return NextResponse.json({ 
      status: "God-Mode Pipeline Executed", 
      locationScanned: preciseLocation, 
      typeScanned: randomVenueType,
      venuesProcessed: targetVenues.length, 
      leadsSaved: savedCount 
    });

  } catch (error: any) {
    return NextResponse.json({ error: "Pipeline Crashed", details: error.message }, { status: 500 });
  }
}     
        // 🧼 Step B: Normalize the data and inject the Smart Fallback
        const finalEmail = contacts.email ? contacts.email : "No Email Found";
        const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
        
        // 🔍 SMART FALLBACK: If no website exists, create a direct Google Search link!
        let finalWebsite = venue.website;
        if (!finalWebsite || finalWebsite === "No Website") {
           const searchQuery = encodeURIComponent(`${venue.name} ${preciseLocation} contact number`);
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
