import axios from "axios";

// Your secret Google Apps Script URL
const GOOGLE_SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbzE0Lhibour2mTXKgUEIfc6YZs5BHLbw7mvNXGsmMKoZt0M5ZWb3_AwnGbeX1c-P65d/exec"; 

export async function saveLeadToSheet(venueData: any) {
  try {
    await axios.post(GOOGLE_SHEET_WEBHOOK_URL, venueData);
    console.log(`✅ Saved to Google Sheets: ${venueData.name}`);
    return true;
  } catch (error) {
    console.error(`🚨 Failed to save ${venueData.name} to Sheets:`, error);
    return false;
  }
}

