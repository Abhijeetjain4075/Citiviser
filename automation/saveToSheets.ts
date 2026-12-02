import axios from "axios";

// FIX: Webhook URL moved from hardcoded source to env var. Hardcoded webhooks
// in source control are a leak — anyone with repo read access could write
// leads directly to the production Google Sheet. Now read from
// GOOGLE_SHEET_WEBHOOK_URL; a missing env var causes an explicit skip rather
// than a silent 404.
const WEBHOOK_URL_ENV = process.env.GOOGLE_SHEET_WEBHOOK_URL ?? "";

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
  if (!WEBHOOK_URL_ENV) {
    console.warn(
      "[saveLeadToSheet] GOOGLE_SHEET_WEBHOOK_URL env var is not set — leads are NOT being saved. " +
      "Add GOOGLE_SHEET_WEBHOOK_URL to your Vercel environment variables to enable lead capture."
    );
    return false;
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      // Attempt to send the payload
      const response = await axios.post(WEBHOOK_URL_ENV, venueData, {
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
    } catch (error: unknown) {
      console.warn(`⚠️ [ATTEMPT ${attempt} FAILED] Could not save ${venueData.name}.`);
      
      // If we are on the final attempt, log the red alert and give up
      if (attempt === retries) {
        console.error(`🚨 [FINAL ERROR] Lost lead ${venueData.name} after ${retries} tries. Error:`, error instanceof Error ? error.message : String(error));
        return false;
      }

      // 🛡️ The "Backoff": Wait 1.5 seconds before trying again to avoid overwhelming Google
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  }
  return false;
}
