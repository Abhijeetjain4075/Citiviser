import axios from "axios";

// Your live, newly deployed Google Apps Script Webhook URL
const GOOGLE_SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbw56AtrGRPvXW_BNlj6luwK6XZnkQlgk0peeFVt26WOOR_bElZ3be4-L6pqbHs1MZTW/exec";

// 🔒 TypeScript Best Practice: Define exactly what 6 things are allowed in the package
interface VenueLead {
  name: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  website: string;
}

/**
 * Sends the extracted lead data to Google Sheets.
 * Includes a robust 3-try auto-retry logic to prevent rate-limiting or dropped rows.
 */
export async function saveLeadToSheet(venueData: VenueLead, retries = 3): Promise<boolean> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      // Attempt to send the payload
      const response = await axios.post(GOOGLE_SHEET_WEBHOOK_URL, venueData, {
        headers: {
          "Content-Type": "application/json",
        },
        timeout: 10000, // ⏱️ 10-second timeout so Vercel never hangs
      });

      // If Google says "OK", log the victory and return true
      if (response.status === 200) {
        console.log(`✅ [SUCCESS] Saved to Sheet: ${venueData.name} (${venueData.city})`);
        return true;
      }
    } catch (error: any) {
      console.warn(`⚠️ [ATTEMPT ${attempt} FAILED] Could not save ${venueData.name}.`);
      
      // If we are on the final attempt, log the red alert and give up
      if (attempt === retries) {
        console.error(`🚨 [FINAL ERROR] Lost lead ${venueData.name} after ${retries} tries. Error:`, error.message);
        return false;
      }

      // 🛡️ The "Backoff": Wait 1.5 seconds before trying again to avoid overwhelming Google
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }
  return false;
}
