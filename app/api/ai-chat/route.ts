// app/api/ai-chat/route.ts — Streaming AI assistant with function calling + RAG
// FIX P1-1: Added IP-based rate limiting (20 requests/hour per IP) and
//           message count cap (20 messages) + per-message content cap (2000 chars).
//           No hard auth wall — chat is open to anonymous visitors for discovery.
// FIX P1-2: Fixed AI system prompt that lied "Host Commission: 10%"
//           Citiviser is zero-commission. SystemPlatformFee = 0 in types/index.ts.
// FIX P3-6: Fixed Civi persona — no longer actively denies being an AI when asked.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
// No more adminDb. Data via Drizzle repos.
import { listVenues, getVenueById, getVenuesByIds } from "@/db/repo/venues";
import { isVenuePubliclyBookable } from "@/lib/venuePublication";
import { runAssistantTurn, venueRAGAnswer, suggestPrice } from "@/lib/groq";
import type { ChatMessage, VenueContext, ToolName } from "@/lib/groq";
import { calcBookingAmounts } from "@/lib/utils";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import type { Venue } from "@/types";
import { indiaLocalDateTimeToEpoch } from "@/lib/bookingPolicy";
import { readJsonWithinLimit } from "@/lib/requestBody";
import { getExplicitBudgetUnitFromMessages } from "@/lib/budgetPolicy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ExtendedToolName = ToolName;

const ChatRequestSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant"]),
    content: z.string().max(2_000),
  }).strict()).min(1).max(50),
  pageContext: z.string().max(200).optional(),
}).strict();

function safePageContext(path: string | undefined): string {
  if (!path || path.length > 200 || !/^\/[A-Za-z0-9/_-]*$/.test(path)) return "Home";
  return path;
}

async function getPlatformContext() {
  // Keep user-generated host/blog content out of the trusted system prompt.
  // Live listing results are supplied only through the public, status-filtered tools.
  return "No private guest, host, or account data is available to this assistant. Use only public tool results and the policies stated in this prompt.";
}

// ── Tool executor ─────────────────────────────────────────────────────────────
async function executeTool(name: ExtendedToolName, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "search_venues": {
      try {
        const city      = String(args.city || "");
        const category  = String(args.category || "");
        const maxGuests = Number(args.maxGuests) || 0;
        const maxBudget = Number(args.maxBudget);
        const budgetUnit = typeof args.budgetUnit === "string" ? args.budgetUnit : "";
        const rows = await listVenues({
          city: city || undefined,
          propertyType: category || undefined,
          status: "published",
          limit: 15,
        });
        let venues = rows;
        if (maxGuests > 0) venues = venues.filter((v: any) => Number(v.maxGuestCapacity || v.capacity || 0) >= maxGuests);
        // Never compare price figures across different billing periods. Without an
        // explicit user-provided billing period, keep matching venues visible and
        // disclose that the budget comparison was not applied.
        const budgetFilterApplied = Number.isFinite(maxBudget) && maxBudget > 0 && !!budgetUnit;
        if (budgetFilterApplied) venues = venues.filter((v: any) => {
          const listedPrice = Number(v.price);
          return v.priceUnit === budgetUnit && Number.isFinite(listedPrice) && listedPrice > 0 && listedPrice <= maxBudget;
        });
        if (!venues.length) return JSON.stringify({ found: 0, message: "No venues found matching those criteria." });
        return JSON.stringify({
          found: venues.length,
          budgetComparison: Number.isFinite(maxBudget) && maxBudget > 0
            ? (budgetUnit ? "Applied only to listings with the matching billing period." : "Not applied: specify per_event, per_day or per_night to compare listing prices fairly.")
            : null,
          venues: venues.slice(0, 5).map((v: any) => ({
            id: v.id, name: v.propertyName, slug: v.slug, category: v.propertyType,
            city: v.city, price: Number(v.price) > 0 ? Number(v.price) : null, priceUnit: v.priceUnit || null,
            minGuestCapacity: Number(v.minGuestCapacity || v.capacity) > 0 ? Number(v.minGuestCapacity || v.capacity) : null,
            maxGuestCapacity: Number(v.maxGuestCapacity || v.capacity) > 0 ? Number(v.maxGuestCapacity || v.capacity) : null,
            url: `/venues/${v.slug}`,
          })),
        });
      } catch { return JSON.stringify({ error: "Search failed." }); }
    }
    case "get_venue_details": {
      try {
        if (!args.venueId) return JSON.stringify({ error: "No venue ID." });
        const v = await getVenueById(String(args.venueId));
        if (!v || !isVenuePubliclyBookable(v)) return JSON.stringify({ error: "Published venue not found." });
        return JSON.stringify({
          name: (v as any).propertyName, category: (v as any).propertyType, city: (v as any).city,
          price: Number((v as any).price) > 0 ? Number((v as any).price) : null,
          priceUnit: (v as any).priceUnit || null,
          minGuestCapacity: Number((v as any).minGuestCapacity || (v as any).capacity) > 0 ? Number((v as any).minGuestCapacity || (v as any).capacity) : null,
          maxGuestCapacity: Number((v as any).maxGuestCapacity || (v as any).capacity) > 0 ? Number((v as any).maxGuestCapacity || (v as any).capacity) : null,
          amenities: (v as any).amenities || [], description: (v as any).description || "",
          url: `/venues/${(v as any).slug}`,
        });
      } catch { return JSON.stringify({ error: "Could not fetch venue details." }); }
    }
    case "check_availability": {
      try {
        if (!args.venueId || !args.date) return JSON.stringify({ error: "Missing venue or date." });
        const date = String(args.date);
        if (indiaLocalDateTimeToEpoch(date, "00:00") === null) return JSON.stringify({ error: "Use a valid event date in YYYY-MM-DD format." });
        const venue = await getVenueById(String(args.venueId));
        if (!venue || !isVenuePubliclyBookable(venue)) {
          return JSON.stringify({ error: "Published venue not found." });
        }
        const { checkDateAvailability } = await import("@/db/repo/bookings");
        const available = await checkDateAvailability(String(args.venueId), date);
        return JSON.stringify({
          available, date,
          message: available ? `No existing booking is recorded for ${date}; ask the host to confirm availability.` : `A booking is already recorded for ${date}.`,
        });
      } catch { return JSON.stringify({ error: "Availability check failed." }); }
    }
    case "get_price_estimate": {
      const price   = Number(args.pricePerDay) || 0;
      const amounts = calcBookingAmounts(price);
      return JSON.stringify({
        totalAmount: price, advanceAmount: amounts.advanceAmount, balanceAmount: amounts.balanceAmount,
        message: `Illustrative estimate only, not a quote or reservation. The current checkout calculates a 20% advance from the host's final total quote; confirm the total, inclusions, and terms with the host. If you accept a host quote, you pay the host directly by UPI.`,
      });
    }
    case "get_booking_help": {
      return JSON.stringify({
        steps: [
          "1. Choose a published listing, submit the event date and guest details, and wait for the host's quote.",
          "2. Review the quote and expiry; the current guest form records a date, not an agreed event time.",
          "3. If you proceed, pay the quoted advance directly to the host using your UPI app. Citiviser does not process or hold the funds.",
          "4. Submit the 12-character UTR. The host must check the transfer against their bank statement.",
          "5. The booking is confirmed only after the host confirms it. Agree the exact time and remaining balance directly with the host.",
        ],
      });
    }
    case "suggest_price": {
      try {
        const result = await suggestPrice({
          venueName: String(args.venueName || "the venue"),
          basePrice:      Number(args.basePrice) || 0,
          userOffer:      Number(args.userOffer) || 0,
        });
        return JSON.stringify(result);
      } catch { return JSON.stringify({ error: "Price suggestion is unavailable right now." }); }
    }
    default: return JSON.stringify({ error: "Unknown tool." });
  }
}

// ── POST Handler ──────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  // Distributed rate limiting — 20 requests per hour per IP.
  // The previous in-memory Map was per-Vercel-instance and could be bypassed
  // by spreading requests across cold-started workers. Now backed by a
  // Postgres counter (see db/repo/rateLimit.ts) that's shared across all
  // instances in the region.
  const ip = getClientIP(req);
  const rl = await checkRateLimit({ key: `ai-chat:${ip}`, max: 20, failClosed: true, windowMs: 60 * 60 * 1000 });
  if (!rl.allowed) {
    const unavailable = rl.backendUnavailable === true;
    return NextResponse.json({
      error: unavailable
        ? "The AI assistant is temporarily unavailable. Please retry shortly."
        : "Rate limit reached. Please wait before sending more messages.",
      resetAt: rl.resetAt,
    }, {
      status: unavailable ? 503 : 429,
      headers: { "Retry-After": String(Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000))) },
    });
  }

  try {
    const bounded = await readJsonWithinLimit(req, 96 * 1024);
    if (!bounded.ok) return NextResponse.json({ error: bounded.status === 413 ? "Payload too large" : "Invalid JSON body" }, { status: bounded.status });
    const parsedBody = ChatRequestSchema.safeParse(bounded.value);
    if (!parsedBody.success) return NextResponse.json({ error: "Invalid chat payload" }, { status: 400 });
    const body = parsedBody.data;
    const safeMessages: ChatMessage[] = body.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
    if (safeMessages.at(-1)?.role !== "user") return NextResponse.json({ error: "The last chat message must be from the user." }, { status: 400 });

    const platformData = await getPlatformContext();

    // FIX P1-2: Commission corrected to 0% (was wrongly "10% flat fee")
    // FIX P3-6: Civi no longer actively lies about being an AI when asked directly
    const systemPrompt: ChatMessage = {
      role: "system",
      content: `You are Civi, Citiviser's AI assistant for venue and stay discovery.

=== CORE IDENTITY ===
- Help users explore published listings and understand the quote and booking process. Do not claim a property, host, identity, or payment is verified. Publication is not an identity or physical-inspection check.
- Tone: Intelligent, warm, witty, enthusiastic. Like a top-tier concierge who genuinely cares.
- If someone sincerely asks whether you are an AI or what technology powers you, respond honestly: "I'm Civi, Citiviser's AI assistant! I'm not able to share details about the underlying model, but I'm here to find you the perfect venue."
- Do NOT deny being an AI when directly and sincerely asked.
- Formatting: Use **bold**, bullet points, and relevant emojis naturally.

=== CONVERSATIONAL LOGIC ===
- General chit-chat: Answer engagingly, then pivot back to venue planning.
  Example: "Great question! ⚡️ Speaking of energy — are we planning a wedding or a corporate event today?"
- Empathy: Validate stress about event planning, then take ownership of the search.

=== CITIVISER BUSINESS LOGIC (ABSOLUTE TRUTH) ===
- Listing data may be incomplete. Missing price, capacity, rating, or location is unknown, not zero or a default. Do not infer or fabricate these fields; direct users to request a host quote.
- Booking commission: currently 0% for guests and hosts in the standard booking flow. A separate optional placement or lead service, if offered, may have its own clearly disclosed price; do not claim every Citiviser service is free.
- Advance: the current checkout calculates 20% of the host's final quote as the advance. This is paid directly to the host; it is not an escrow or a payment processed by Citiviser.
- Payments: Direct UPI from guest to host. No middleman. No holding of funds.
- Verification: Only listings with an administrator-recorded host-authority review may be published and bookable. That review is limited to host authority and is not proof of physical inspection, property condition, photo authenticity, amenities, prices, safety, current availability, or future performance. AI does not verify venue identity, ownership, property condition or payment. Never claim "AI-verified" or "secure UPI".
- Payments: A guest may pay a quoted advance directly to the host using UPI. Citiviser does not process, hold, or escrow the money. The host manually checks the UTR against their bank statement; the booking is not confirmed until the host confirms it. Do not say payment is secure, instant, or AI-verified.
- Booking details: The current guest request records an event date, not a time. Exact time, availability, and balance must be agreed with the host. A search/availability check is not a host confirmation.
- Price suggestions: You may calculate an illustrative midpoint only when asked. It is not negotiation; it is not sent to the host and does not accept, reject, or submit an offer.
- Cancellation: describe the published 50%/25%/0% refund tiers only as policy amounts on the advance, settled directly by the host; do not promise the host has sent a refund or that Citiviser can process it.

=== PAGE CONTEXT ===
User is currently on the page path: "${safePageContext(body.pageContext)}"
If they say "this venue" and path contains "/venues/", they mean that venue — don't ask which one.

=== LIVE PLATFORM KNOWLEDGE ===
${platformData}`,
    };

    const mutableMessages: ChatMessage[] = [systemPrompt, ...safeMessages];
    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        const sse = (event: string, data: unknown) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch {}
        };
        try {
          const turn1 = await runAssistantTurn(mutableMessages);
          if (turn1.toolCall) {
            const { name, args, callId } = turn1.toolCall;
            sse("tool_start", { name, label: toolLabel(name as ExtendedToolName) });
            // Model tool-call arguments are untrusted JSON. The parser in
            // lib/groq validates declared tool parameters, and this final
            // boundary additionally requires a plain object before execution.
            const rawArgs = args && typeof args === "object" && !Array.isArray(args)
              ? args as Record<string, unknown>
              : {};
            // Never trust a model-inferred budget period. The user's actual
            // conversation text is the source of truth for price comparisons.
            const toolArgs: Record<string, unknown> = name === "search_venues"
              ? { ...rawArgs, budgetUnit: getExplicitBudgetUnitFromMessages(safeMessages) ?? undefined }
              : rawArgs;
            const rawResult = await executeTool(name as ExtendedToolName, toolArgs);
            const parsed    = JSON.parse(rawResult) as Record<string, unknown>;
            if (name === "search_venues" && Array.isArray(parsed.venues) && parsed.venues.length > 0) {
              const venueList      = parsed.venues as any[];
              // Single IN-query instead of N per-hit lookups (was N+1).
              const snaps = await getVenuesByIds(venueList.map((v: any) => String(v.id)).slice(0, 15)).catch(() => []);
              const byId = new Map((snaps as any[]).map((s: any) => [s.id, s]));
              const venueContexts: VenueContext[] = venueList.slice(0, 15).map((v: any) => {
                  const d: any = byId.get(v.id) || {};
                  return {
                    id: v.id, propertyName: String(d.propertyName || v.name || "Venue"),
                    category: String(d.category || v.category || "Venue"), city: String(d.city || v.city || ""),
                    price: Number(d.price || v.price || 0),
                    priceUnit: d.priceUnit || v.priceUnit || null,
                    minGuestCapacity: Number(d.minGuestCapacity || d.capacity || 0),
                    maxGuestCapacity: Number(d.maxGuestCapacity || d.capacity || 0),
                    amenities: (Array.isArray(d.amenities) ? d.amenities : []) as string[],
                    description: String(d.aiDescription || d.description || ""),
                    rating: Number(d.rating || v.rating || 0), bookingCount: Number(d.bookingCount || 0),
                    slug: String(d.slug || v.slug || ""),
                  };
                });
              const lastUser = [...mutableMessages].reverse().find(m => m.role === "user")?.content ?? "";
              const rag = await venueRAGAnswer({ question: lastUser, venues: venueContexts, city: typeof rawArgs.city === "string" ? rawArgs.city : "" });
              sse("rag_result", { answer: rag.answer, suggestedVenues: rag.suggestedVenues });
            }
            if (name === "suggest_price") sse("price_suggestion", { result: parsed });
            sse("tool_end", { name, result: parsed });
            mutableMessages.push({
              role: "assistant", content: "",
              tool_calls: [{ id: callId, type: "function" as const, function: { name, arguments: JSON.stringify(args) } }],
            });
            mutableMessages.push({ role: "tool", content: rawResult, tool_call_id: callId });
            const turn2 = await runAssistantTurn(mutableMessages);
            if (turn2.text) sse("message", { text: turn2.text });
          } else {
            if (turn1.text) sse("message", { text: turn1.text });
          }
          sse("done", {});
        } catch (err: unknown) {
          console.error("AI Chat Stream Error:", err);
          sse("message", { text: "I experienced a brief connection drop. Could you repeat that?" });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type":      "text/event-stream; charset=utf-8",
        "Cache-Control":     "no-cache, no-transform",
        "Connection":        "keep-alive",
        "X-Accel-Buffering": "no",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: unknown) {
    console.error("POST Handler Fatal Error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

function toolLabel(name: ExtendedToolName): string {
  const map: Record<ExtendedToolName, string> = {
    search_venues:      "Searching published listings…",
    get_venue_details:  "Fetching venue details…",
    check_availability: "Checking recorded bookings…",
    get_price_estimate: "Estimating the quoted amount…",
    get_booking_help:   "Loading booking policies…",
    suggest_price:      "Calculating an illustrative, non-binding price suggestion…",
  };
  return map[name] ?? "Processing…";
}
