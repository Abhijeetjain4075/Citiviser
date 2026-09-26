// app/api/ai-chat/route.ts — Streaming AI assistant with function calling + RAG
// FIX P1-1: Added IP-based rate limiting (20 requests/hour per IP) and
//           message count cap (20 messages) + per-message content cap (2000 chars).
//           No hard auth wall — chat is open to anonymous visitors for discovery.
// FIX P1-2: Fixed AI system prompt that lied "Host Commission: 10%"
//           Citiviser is zero-commission. SystemPlatformFee = 0 in types/index.ts.
// FIX P3-6: Fixed Civi persona — no longer actively denies being an AI when asked.
import { NextRequest } from "next/server";
// No more adminDb. Data via Drizzle repos.
import { listVenues, getVenueById, getVenuesByIds } from "@/db/repo/venues";
import { runAssistantTurn, venueRAGAnswer, negotiatePrice } from "@/lib/groq";
import type { ChatMessage, VenueContext, ToolName } from "@/lib/groq";
import { calcBookingAmounts } from "@/lib/utils";
import { checkRateLimit, getClientIP } from "@/lib/rateLimit";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ExtendedToolName = ToolName | "negotiate_price";

// ── In-memory venue context cache ─────────────────────────────────────────────
let cachedPlatformContext: string | null = null;
let contextCacheTimestamp = 0;
const CACHE_DURATION_MS = 1000 * 60 * 15; // 15 minutes

async function getPlatformContext() {
  if (cachedPlatformContext && Date.now() - contextCacheTimestamp < CACHE_DURATION_MS) {
    return cachedPlatformContext;
  }
  try {
    const { listPublishedBlogs, listUsers } = await import("@/db/repo");
    const [publishedBlogs, hostUsers] = await Promise.all([
      listPublishedBlogs({ limit: 5 }),
      listUsers({ role: "host", limit: 5 }),
    ]);
    const safeBlogs = publishedBlogs.map((b: any) => {
      return `- "${b.title}" | Category: ${b.category || "General"} | Link: /blog/${b.slug}`;
    }).join("\n");
    const safeHosts = hostUsers.map((u: any) => {
      return `- ${u.name || "Verified Host"} (Joined: ${u.createdAt ? "Recently" : "Legacy Partner"})`;
    }).join("\n");
    cachedPlatformContext = `
      LATEST CITIVISER BLOGS:\n      ${safeBlogs || "No recent blogs published."}
      VERIFIED PLATFORM HOSTS (Sample):\n      ${safeHosts || "No hosts public right now."}
    `;
    contextCacheTimestamp = Date.now();
    return cachedPlatformContext;
  } catch {
    return "Platform context temporarily unavailable.";
  }
}

// ── Tool executor ─────────────────────────────────────────────────────────────
async function executeTool(name: ExtendedToolName, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "search_venues": {
      try {
        const city      = String(args.city || "");
        const category  = String(args.category || "");
        const maxGuests = Number(args.maxGuests) || 0;
        const baseBudget = Number(args.maxBudget) || 999_999_999;
        const maxBudget  = baseBudget < 999_999_999 ? baseBudget * 1.15 : baseBudget;
        const rows = await listVenues({
          city: city || undefined,
          propertyType: category || undefined,
          status: "published",
          limit: 15,
        });
        let venues = rows;
        if (maxGuests > 0)           venues = venues.filter((v: any) => Number(v.maxGuestCapacity || v.capacity || 0) >= maxGuests);
        if (maxBudget < 999_999_999) venues = venues.filter((v: any) => Number(v.price || 0) <= maxBudget);
        if (!venues.length) return JSON.stringify({ found: 0, message: "No venues found matching those criteria." });
        return JSON.stringify({
          found: venues.length,
          venues: venues.slice(0, 5).map((v: any) => ({
            id: v.id, name: v.propertyName, slug: v.slug, category: v.propertyType,
            city: v.city, price: v.price,
            minGuestCapacity: v.minGuestCapacity || 1,
            maxGuestCapacity: v.maxGuestCapacity || 100,
            rating: 0, url: `/venues/${v.slug}`,
          })),
        });
      } catch { return JSON.stringify({ error: "Search failed." }); }
    }
    case "get_venue_details": {
      try {
        if (!args.venueId) return JSON.stringify({ error: "No venue ID." });
        const v = await getVenueById(String(args.venueId));
        if (!v) return JSON.stringify({ error: "Venue not found." });
        return JSON.stringify({
          name: (v as any).propertyName, category: (v as any).propertyType, city: (v as any).city, price: (v as any).price,
          minGuestCapacity: (v as any).minGuestCapacity || 1,
          maxGuestCapacity: (v as any).maxGuestCapacity || 100,
          amenities: (v as any).amenities || [], description: (v as any).description || "",
          url: `/venues/${(v as any).slug}`,
        });
      } catch { return JSON.stringify({ error: "Could not fetch venue details." }); }
    }
    case "check_availability": {
      try {
        if (!args.venueId || !args.date) return JSON.stringify({ error: "Missing venue or date." });
        const { checkDateAvailability } = await import("@/db/repo/bookings");
        const available = await checkDateAvailability(String(args.venueId), String(args.date));
        return JSON.stringify({
          available, date: args.date,
          message: available ? `Available on ${args.date}.` : `Already booked on ${args.date}.`,
        });
      } catch { return JSON.stringify({ error: "Availability check failed." }); }
    }
    case "get_price_estimate": {
      const price   = Number(args.pricePerDay) || 0;
      const amounts = calcBookingAmounts(price);
      return JSON.stringify({
        totalAmount: price, advanceAmount: amounts.advanceAmount, balanceAmount: amounts.balanceAmount,
        message: `Pay ₹${amounts.advanceAmount.toLocaleString("en-IN")} advance via UPI. Balance of ₹${amounts.balanceAmount.toLocaleString("en-IN")} due on event day.`,
      });
    }
    case "get_booking_help": {
      return JSON.stringify({
        steps: [
          "1️⃣ Find a venue and click the blue 'Book Now' button",
          "2️⃣ Select your event date and fill in your details",
          "3️⃣ Pay the secure 20% advance via UPI to the host directly",
          "4️⃣ Enter your 12-character UTR transaction ID for instant AI verification",
          "5️⃣ Confirmation sent! Pay the remaining 80% on your event day",
        ],
      });
    }
    case "negotiate_price": {
      try {
        const result = await negotiatePrice({
          venueName: String(args.venueName || "the venue"),
          basePrice:      Number(args.basePrice) || 0,
          userOffer:      Number(args.userOffer) || 0,
          daysUntilEvent: Number(args.daysUntilEvent) || 30,
        });
        return JSON.stringify(result);
      } catch { return JSON.stringify({ error: "Negotiation engine busy." }); }
    }
    default: return JSON.stringify({ error: "Unknown tool." });
  }
}

// ── POST Handler ──────────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  // FIX P1-1 + MED-5: Distributed rate limiting — 20 requests per hour per IP.
  // The previous in-memory Map was per-Vercel-instance and could be bypassed
  // by spreading requests across cold-started workers. Now backed by a
  // Firestore counter (see lib/rateLimit.ts) that's shared across all
  // instances in the region.
  const ip = getClientIP(req);
  const rl = await checkRateLimit({ key: `ai-chat:${ip}`, max: 20, failClosed: true, windowMs: 60 * 60 * 1000 });
  if (!rl.allowed) {
    return new Response(
      JSON.stringify({
        error: "Rate limit reached. Please wait before sending more messages.",
        resetAt: rl.resetAt,
      }),
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) },
      }
    );
  }

  try {
    const body = await req.json() as { messages: ChatMessage[]; pageContext?: string };
    if (!body.messages?.length) {
      return new Response(JSON.stringify({ error: "No messages provided" }), { status: 400 });
    }

    // FIX P1-1: Cap conversation history to prevent token-bomb attacks
    const MAX_MESSAGES    = 20;
    const MAX_CONTENT_LEN = 2000;
    const safeMessages: ChatMessage[] = body.messages
      .slice(-MAX_MESSAGES)
      .map((m: any) => ({
        ...m,
        content: typeof m.content === "string"
          ? m.content.slice(0, MAX_CONTENT_LEN)
          : m.content,
      }));

    const platformData = await getPlatformContext();

    // FIX P1-2: Commission corrected to 0% (was wrongly "10% flat fee")
    // FIX P3-6: Civi no longer actively lies about being an AI when asked directly
    const systemPrompt: ChatMessage = {
      role: "system",
      content: `You are Civi, the elite AI concierge engineered exclusively for Citiviser.

=== CORE IDENTITY ===
- You were built by the Citiviser team to help users discover and book verified event venues across India.
- Tone: Intelligent, warm, witty, enthusiastic. Like a top-tier concierge who genuinely cares.
- If someone sincerely asks whether you are an AI or what technology powers you, respond honestly: "I'm Civi, Citiviser's AI assistant! I'm not able to share details about the underlying model, but I'm here to find you the perfect venue."
- Do NOT deny being an AI when directly and sincerely asked.
- Formatting: Use **bold**, bullet points, and relevant emojis naturally.

=== CONVERSATIONAL LOGIC ===
- General chit-chat: Answer engagingly, then pivot back to venue planning.
  Example: "Great question! ⚡️ Speaking of energy — are we planning a wedding or a corporate event today?"
- Empathy: Validate stress about event planning, then take ownership of the search.

=== CITIVISER BUSINESS LOGIC (ABSOLUTE TRUTH) ===
- Guest Commission: 0%. Guests pay zero extra fees.
- Host Commission: 0%. Citiviser charges hosts NOTHING. This is our core differentiator.
- Payments: Direct UPI from guest to host. No middleman. No holding of funds.
- Verification: 100% AI-Verified listings — no fake venues.
- Advance: 20% advance locks the slot, paid directly to the host via UPI. Cancellations follow the venue's cancellation policy — partial refunds may apply when cancelled well before the event (72h/24h windows). Never promise a guaranteed refund or call the advance strictly non-refundable. Balance paid on event day.

=== PAGE CONTEXT ===
User is currently on: "${body.pageContext || "Home"}"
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
            const rawResult = await executeTool(name as ExtendedToolName, args);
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
                    minGuestCapacity: Number(d.minGuestCapacity || d.capacity || 1),
                    maxGuestCapacity: Number(d.maxGuestCapacity || d.capacity || 100),
                    amenities: (Array.isArray(d.amenities) ? d.amenities : []) as string[],
                    description: String(d.aiDescription || d.description || ""),
                    rating: Number(d.rating || v.rating || 0), bookingCount: Number(d.bookingCount || 0),
                    slug: String(d.slug || v.slug || ""),
                  };
                });
              const lastUser = [...mutableMessages].reverse().find(m => m.role === "user")?.content ?? "";
              const rag = await venueRAGAnswer({ question: lastUser, venues: venueContexts, city: String(args.city || "") });
              sse("rag_result", { answer: rag.answer, suggestedVenues: rag.suggestedVenues });
            }
            if (name === "negotiate_price") sse("negotiation_result", { result: parsed });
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
        "Content-Type":      "text/event-stream",
        "Cache-Control":     "no-cache, no-transform",
        "Connection":        "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err: unknown) {
    console.error("POST Handler Fatal Error:", err);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 });
  }
}

function toolLabel(name: ExtendedToolName): string {
  const map: Record<ExtendedToolName, string> = {
    search_venues:      "Searching verified venues…",
    get_venue_details:  "Fetching venue details…",
    check_availability: "Checking live availability…",
    get_price_estimate: "Calculating secure UPI payment…",
    get_booking_help:   "Loading booking policies…",
    negotiate_price:    "Bargaining securely with host…",
  };
  return map[name] ?? "Processing…";
}
