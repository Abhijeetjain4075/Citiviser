import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractContactsDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

// 🛑 1,000,000% LOGIC: Force Vercel to NEVER cache.
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    // 🔒 1. ULTIMATE SECURITY SHIELD
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      console.warn("🚨 [SECURITY] Unauthorized access blocked.");
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // 🗺️ 2. THE INDIA OMNI-MATRIX (States & Cities)
    const INDIA_MATRIX: Record<string, string[]> = {
      "Andhra Pradesh": ["Visakhapatnam", "Vijayawada", "Guntur", "Nellore", "Tirupati", "Kurnool", "Rajahmundry"],
      "Arunachal Pradesh": ["Itanagar", "Tawang", "Pasighat", "Ziro"],
      "Assam": ["Guwahati", "Dibrugarh", "Silchar", "Jorhat", "Tezpur"],
      "Bihar": ["Patna", "Gaya", "Bhagalpur", "Muzaffarpur", "Purnia", "Darbhanga"],
      "Chhattisgarh": ["Raipur", "Bhilai", "Bilaspur", "Korba", "Durg"],
      "Goa": ["Panaji", "Margao", "Vasco da Gama", "Mapusa", "Ponda"],
      "Gujarat": ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Bhavnagar", "Jamnagar", "Junagadh", "Gandhinagar"],
      "Haryana": ["Gurugram", "Faridabad", "Panipat", "Ambala", "Rohtak", "Hisar", "Karnal"],
      "Himachal Pradesh": ["Shimla", "Manali", "Dharamshala", "Solan", "Mandi"],
      "Jharkhand": ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Deoghar"],
      "Karnataka": ["Bangalore", "Mysore", "Mangalore", "Hubli", "Belagavi", "Udupi", "Shimoga"],
      "Kerala": ["Thiruvananthapuram", "Kochi", "Kozhikode", "Thrissur", "Kollam", "Kannur", "Alappuzha"],
      "Madhya Pradesh": ["Indore", "Bhopal", "Jabalpur", "Gwalior", "Ujjain", "Sagar", "Rewa"],
      "Maharashtra": ["Mumbai", "Pune", "Nagpur", "Nashik", "Aurangabad", "Thane", "Navi Mumbai", "Kolhapur", "Solapur"],
      "Odisha": ["Bhubaneswar", "Cuttack", "Rourkela", "Berhampur", "Puri", "Sambalpur"],
      "Punjab": ["Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Bathinda", "Mohali", "Pathankot"],
      "Rajasthan": ["Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer", "Bikaner", "Bhilwara", "Alwar"],
      "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Tirunelveli", "Vellore", "Erode"],
      "Telangana": ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam"],
      "Uttar Pradesh": ["Lucknow", "Kanpur", "Ghaziabad", "Agra", "Varanasi", "Meerut", "Allahabad", "Noida", "Bareilly", "Aligarh"],
      "Uttarakhand": ["Dehradun", "Haridwar", "Roorkee", "Rishikesh", "Haldwani", "Nainital"],
      "West Bengal": ["Kolkata", "Asansol", "Siliguri", "Durgapur", "Darjeeling", "Howrah", "Kharagpur"],
      "Union Territories": ["New Delhi", "Chandigarh", "Puducherry", "Srinagar", "Jammu", "Leh", "Port Blair", "Daman"]
    };
    
    // 🏨 3. THE EXPANDED HOSPITALITY DICTIONARY
    const venueTypes = [
      "Banquet Hall", "Hotel", "Resort", "Marriage Palace", "Event Venue", 
      "Convention Center", "Guest House", "Lodge", "Farmhouse", "Party Hall", 
      "Heritage Hotel", "Luxury Resort", "Wedding Venue", "Conference Center", 
      "Boutique Hotel", "Motel", "Dharamshala", "Function Hall", "Club House", "Villa"
    ];

    // 🎡 4. THE TWO-STEP PRECISION SPIN
    const states = Object.keys(INDIA_MATRIX);
    const randomState = states[Math.floor(Math.random() * states.length)];
    const citiesInState = INDIA_MATRIX[randomState];
    const randomCity = citiesInState[Math.floor(Math.random() * citiesInState.length)];
    const randomVenueType = venueTypes[Math.floor(Math.random() * venueTypes.length)];

    // We combine City and State so the map radar never gets confused!
    const preciseLocation = `${randomCity}, ${randomState}`;

    console.log(`🚀 [ENGINE START] Hunting for ${randomVenueType}s in ${preciseLocation}...`);

    // 📡 5. RADAR PING
    const venues = await discoverVenuesDynamically(preciseLocation, randomVenueType);
    const targetVenues = venues.slice(0, 15);
    
    if (targetVenues.length === 0) {
      return NextResponse.json({ 
        status: "Completed - No Venues Found on Radar", 
        locationScanned: preciseLocation, 
        typeScanned: randomVenueType,
        venuesFound: 0 
      });
    }

    let savedCount = 0;

    // ⚡ 6. PARALLEL QUANTUM PROCESSING
    const processingPromises = targetVenues.map(async (venue) => {
      try {
        const contacts = await extractContactsDynamically(venue.website, venue.phone);

        const finalEmail = contacts.email ? contacts.email : (venue.website ? "Check Website Manually" : "No Email Found");
        const finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
        const finalWebsite = venue.website ? venue.website : "No Website";

        const wasSaved = await saveLeadToSheet({
          name: venue.name,
          city: preciseLocation, // Saves exactly as "City, State" in your sheet!
          address: venue.address,
          email: finalEmail,
          phone: finalPhone,
          website: finalWebsite
        });

        if (wasSaved) savedCount++;
      } catch (venueError: any) {
        console.error(`⚠️ Failed to process ${venue.name}:`, venueError.message);
      }
    });

    await Promise.allSettled(processingPromises);

    // 🏁 7. MISSION ACCOMPLISHED
    return NextResponse.json({ 
      status: "Omni-Matrix Pipeline Executed", 
      locationScanned: preciseLocation, 
      typeScanned: randomVenueType,
      venuesProcessed: targetVenues.length, 
      leadsSaved: savedCount 
    });

  } catch (masterError: any) {
    console.error("💥 [CRITICAL ENGINE FAILURE]", masterError.message);
    return NextResponse.json({ 
      error: "Pipeline Crashed", 
      details: masterError.message 
    }, { status: 500 });
  }
                            }
      
