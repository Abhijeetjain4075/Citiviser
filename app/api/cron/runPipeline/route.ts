import { NextResponse } from "next/server";
import { discoverVenuesDynamically } from "@/automation/discoverVenues";
import { extractContactsDynamically } from "@/automation/extractContacts";
import { saveLeadToSheet } from "@/automation/saveToSheets";

export const maxDuration = 60; 
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    if (!process.env.CRON_SECRET) {
      return new NextResponse('CRON_SECRET not configured', { status: 500 });
    }
    const authHeader = request.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return new NextResponse('Unauthorized', { status: 401 });
    }

    // Nightly retention: purge expired PII logs (best-effort, never blocks pipeline).
    try {
      const { purgeExpiredLogs } = await import("@/lib/retention");
      await purgeExpiredLogs();
    } catch (e) {
      console.warn("[runPipeline] retention purge failed:", e);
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
      "Chandni Chowk", "Daryaganj", "Rajendra Place", "Chanakyapuri", "Lodhi Colony", "Ghitorni"
    ];
    
    const venueTypes = [
      "Hotel", "Resort", "Motel", "Lodge", "Guest House", "Boutique Hotel", "Heritage Hotel",
      "Service Apartment", "Rental Room", "Homestay", "Villa", "Hostel", "PG", "Paying Guest", "Dharamshala",
      "Banquet Hall", "Marriage Palace", "Event Venue", "Convention Center", "Conference Center", "Auditorium",
      "Farmhouse", "Party Hall", "Wedding Venue", "Club House", "Party Lawn", "Marriage Lawn", "Tent House"
    ];

    // 🌪️ CLUSTER BOMB LOGIC: Pick 3 random neighborhoods and 3 random venue types
    const shuffledNeighborhoods = [...DELHI_NEIGHBORHOODS].sort(() => 0.5 - Math.random()).slice(0, 3);
    const shuffledVenueTypes = [...venueTypes].sort(() => 0.5 - Math.random()).slice(0, 3);

    console.log(`🚀 [CLUSTER BOMB ARMED] Targets: ${shuffledNeighborhoods.join(", ")}`);
    console.log(`🎯 [PAYLOADS] ${shuffledVenueTypes.join(", ")}`);

    // Run only three bounded, paired searches. The provider throttle is
    // serialized; launching the Cartesian product concurrently previously
    // caused a burst and made the 60-second cron budget unpredictable.
    const radarPromises = shuffledNeighborhoods.map((neighborhood, index) =>
      discoverVenuesDynamically(`${neighborhood}, Delhi`, shuffledVenueTypes[index])
    );
    const radarResults = await Promise.allSettled(radarPromises);
    let allVenues: any[] = [];

    // Gather all surviving data from the 9 radar strikes
    radarResults.forEach((result: any) => {
      if (result.status === 'fulfilled' && result.value.length > 0) {
        allVenues = allVenues.concat(result.value);
      }
    });

    // 🧹 Remove duplicates
    const uniqueVenues = Array.from(new Map(allVenues.map((item: any) => [item.name, item])).values());
    const targetVenues = uniqueVenues.slice(0, 10); 
    
    if (targetVenues.length === 0) {
      return NextResponse.json({ status: "No Venues Found", neighborhoods: shuffledNeighborhoods });
    }

    let savedCount = 0;
    const BATCH_SIZE = 5;

    for (let i = 0; i < targetVenues.length; i += BATCH_SIZE) {
      const batch = targetVenues.slice(i, i + BATCH_SIZE);
      
      const batchPromises = batch.map(async (venue: any) => {
        try {
          if (!venue || !venue.name) return;

          const contacts = await extractContactsDynamically(venue.website, venue.phone);

          const finalEmail = contacts.email ? contacts.email : "No Email Found";
          let finalPhone = contacts.phone ? contacts.phone : (venue.phone ? venue.phone : "No Phone Found");
          
          // 🛑 ACTIONABLE LEAD FILTER: Trash it if there's no contact info
          if (finalEmail === "No Email Found" && finalPhone === "No Phone Found") {
             return; 
          }

          // 🛡️ THE #ERROR! SHIELD: Prepend an apostrophe so Google Sheets treats it as text, not math!
          if (finalPhone !== "No Phone Found") {
            finalPhone = "'" + finalPhone; 
          }

          let finalWebsite = venue.website;
          if (!finalWebsite || finalWebsite.trim() === "") {
             const safeName = venue.name.substring(0, 60); 
             const searchQuery = encodeURIComponent(`${safeName} ${venue.city} official contact number`);
             finalWebsite = `https://www.google.com/search?q=${searchQuery}`;
          }

          // FIX MED-7: De-dup against the recent-pipeline-saves log. The previous
          // behaviour saved every scraper result to the Google Sheet on every
          // cron run — the same leads accumulated every hour. Now we record a
          // dedupe hash (name|city|phone) to a Firestore collection and skip
          // any match within the dedup window (default 30 days). The sheet
          // operator can also expire entries via the admin panel.
          const dedupKey = `${(venue.name || "").toLowerCase().trim()}|${(venue.city || "").toLowerCase().trim()}|${(finalPhone || "").replace(/\D/g, "").slice(-10)}`;

          // Dedupe via Postgres (db/repo/bookings → pipelineSaves)
          const { getPipelineSave, upsertPipelineSave } = await import("@/db/repo/bookings");
          const existing = await getPipelineSave(dedupKey);
          if (existing) {
            // Already saved in the last 30 days — skip.
            return;
          }

          const wasSaved = await saveLeadToSheet({
            name: venue.name,
            city: venue.city,
            address: venue.address,
            email: finalEmail,
            phone: finalPhone, // Sent securely with the apostrophe!
            website: finalWebsite
          });

          if (wasSaved) {
            await upsertPipelineSave({
              key:    dedupKey,
              name:   venue.name,
              city:   venue.city,
              phone:  finalPhone,
            }).catch((err: any) => console.warn("[runPipeline] dedup write failed:", err as any));
            savedCount++;
          }
        } catch (error: unknown) {
          console.error(`⚠️ Skip ${venue?.name || "Unknown Venue"}:`, error);
        }
      });

      await Promise.allSettled(batchPromises);
    }

    return NextResponse.json({ 
      status: "Cluster Bomb Pipeline Executed", 
      neighborhoodsScanned: shuffledNeighborhoods, 
      typesScanned: shuffledVenueTypes,
      venuesProcessed: targetVenues.length, 
      leadsSaved: savedCount 
    });

  } catch (error: unknown) {
    console.error("Pipeline crashed:", error);
    return NextResponse.json({ error: "Pipeline failed." }, { status: 500 });
  }
              }
