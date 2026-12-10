import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { submitQuoteForCaller } from "@/lib/bookingOperations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "private, no-store, max-age=0" } as const;

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const caller = await requireApiAuth(req);
  if (caller instanceof Response) return caller;
  if (!caller.isHost && !caller.isAdmin) {
    return NextResponse.json({ success: false, error: "Host access required." }, {
      status: 403,
      headers: PRIVATE_HEADERS,
    });
  }

  const { id } = await context.params;
  if (!id || id.length > 120) {
    return NextResponse.json({ success: false, error: "Invalid inquiry reference." }, {
      status: 400,
      headers: PRIVATE_HEADERS,
    });
  }

  const bounded = await readJsonWithinLimit(req, 4 * 1024);
  if (!bounded.ok) {
    return NextResponse.json({ success: false, error: "Invalid request body." }, {
      status: bounded.status,
      headers: PRIVATE_HEADERS,
    });
  }

  const payload = bounded.value as Record<string, unknown>;
  const form = new FormData();
  form.set("leadId", id);
  if (typeof payload.hostQuoteAmount === "number" || typeof payload.hostQuoteAmount === "string") {
    form.set("hostQuoteAmount", String(payload.hostQuoteAmount));
  }
  if (typeof payload.hostQuote === "string") form.set("hostQuote", payload.hostQuote);
  if (typeof payload.timeSlot === "string") form.set("timeSlot", payload.timeSlot);

  const result = await submitQuoteForCaller(caller, form);
  return NextResponse.json(result, {
    status: result.success ? 200 : result.error?.toLowerCase().includes("temporarily") ? 503 : 409,
    headers: PRIVATE_HEADERS,
  });
}
