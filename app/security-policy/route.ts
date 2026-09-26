import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

// Serves the repository root's SECURITY.md at a real, public URL.
//
// Next.js only serves the public/ directory and defined routes over HTTP --
// a root-level SECURITY.md file (the GitHub-convention location, and where
// GitHub itself renders a "Security" tab from) is not otherwise web-
// accessible, and this repo is currently private, so linking to the GitHub
// version from public/.well-known/security.txt would be a dead link for
// any external, unauthenticated security researcher.
//
// Deliberately reads the actual root SECURITY.md at request time rather
// than maintaining a synced copy in public/ -- a manually-duplicated copy
// is exactly the kind of drift risk this codebase has found and fixed
// multiple times elsewhere this session (getRefundAmount vs. cancelBooking's
// own logic, logError vs. the log-error route's separate implementation).
// One canonical file, read fresh on every request.
export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "SECURITY.md");
    const content = await readFile(filePath, "utf-8");
    return new NextResponse(content, {
      headers: { "Content-Type": "text/markdown; charset=utf-8" },
    });
  } catch (err: unknown) {
    console.error("Failed to read SECURITY.md:", err);
    return new NextResponse("Security policy temporarily unavailable.", { status: 500 });
  }
}
