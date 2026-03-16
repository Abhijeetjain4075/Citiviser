import axios from "axios";

// Your secret Google Apps Script URL
const GOOGLE_SHEET_WEBHOOK_URL = "https://script.google.com/macros/s/AKfycbw0asBD0PqT6kR5-uNdPpZpBUQJ96Y7BjI9fpO6KF8AaVeM7Q0PWaWdUW-w20JGVb-S/exec"; 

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

