import { adminDb } from "@/lib/firebaseAdmin";

export async function saveVenueLead(venueData: any) {
  try {
    // We use the placeId as the document ID so we never save duplicates
    const leadRef = adminDb.collection("venue_leads").doc(venueData.placeId);
    
    // Check if we already found this venue before
    const doc = await leadRef.get();
    if (doc.exists) {
      console.log(`Lead already exists: ${venueData.name}`);
      return false; 
    }

    // Save the new lead securely
    await leadRef.set({
      ...venueData,
      status: "Discovered", // Status helps you filter them later
      discoveredAt: new Date(),
    });

    console.log(`✅ Saved new lead: ${venueData.name}`);
    return true;
  } catch (error) {
    console.error(`🚨 Failed to save lead ${venueData.name}:`, error);
    return false;
  }
}

