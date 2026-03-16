import axios from "axios";

export async function extractEmailDynamically(url: string | null) {
  // If there is no website, or it's a fake google link, skip it
  if (!url || url.includes("google.com/search") || url === "") return null;

  try {
    // Visit the website (with a 5-second limit so Vercel doesn't crash)
    const { data } = await axios.get(url, { timeout: 5000 });
    
    // Look for anything that looks like an email address
    const emailMatch = data.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    
    return emailMatch ? emailMatch[0] : null;
  } catch (error) {
    console.log(`Could not extract email from ${url}`);
    return null;
  }
}

