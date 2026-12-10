import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { submitUTRForCaller } from "@/lib/bookingOperations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

export async function POST(req: NextRequest) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;

  const bounded = await readJsonWithinLimit(req, 2 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ success: false, error: "Invalid request body." }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const payload = bounded.value as {
    leadId?: unknown;
    venueId?: unknown;
    utr?: unknown;
  };
  const form = new FormData();
  if (typeof payload.leadId === "string") form.set("leadId", payload.leadId);
  if (typeof payload.venueId === "string") form.set("venueId", payload.venueId);
  if (typeof payload.utr === "string") form.set("utr", payload.utr);

  const result = await submitUTRForCaller(caller, form);
  return NextResponse.json(result, {
    status: result.success ? 200 : result.error?.toLowerCase().includes("temporarily") ? 503 : 409,
    headers: PRIVATE_HEADERS,
  });
}
