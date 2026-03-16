import axios from "axios";
import * as cheerio from "cheerio";

export async function extractEmailDynamically(websiteUrl: string): Promise<string | null> {
  if (!websiteUrl) return null;

  try {
    // 1. Fetch the live HTML of the venue's website
    const { data } = await axios.get(websiteUrl, { timeout: 10000 });
    const $ = cheerio.load(data);
    const html = $("body").text();

    // 2. Advanced Regex to find valid emails
    const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;
    const foundEmails = html.match(emailRegex);

    if (!foundEmails) return null;

    // 3. Filter out fake emails (like wix@sentry.io or placeholder images)
    const validEmails = foundEmails.filter(email => 
      !email.includes("sentry") && 
      !email.includes("example") &&
      !email.endsWith(".png")
    );

    // Return the first valid email found
    return validEmails.length > 0 ? validEmails[0].toLowerCase() : null;
  } catch (error) {
    return null; // Silently fail and move to the next venue if the site is down
  }
}


