// app/api/ai-chat/route.ts — Streaming AI assistant with function calling + RAG
// FIX P1-1: Added IP-based rate limiting (20 requests/hour per IP) and
//           message count cap (20 messages) + per-message content cap (2000 chars).
//           No hard auth wall — chat is open to anonymous visitors for discovery.
// FIX P1-2: Fixed AI system prompt that lied "Host Commission: 10%"
//           Citiviser is zero-commission. SystemPlatformFee = 0 in types/index.ts.
// FIX P3-6: Fixed Civi persona — no longer actively denies being an AI when asked.
import { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { runAssistantTurn, venueRAGAnswer, negotiatePrice } from "@/lib/groq";
import type { ChatMessage, VenueContext, ToolName } from "@/lib/groq";
import { calcBookingAmounts } from "@/lib/utils";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ExtendedToolName = ToolName | "negotiate_price";

// ── Rate limiter ─────────────────────────────────────────────────────────────
interface RateLimitRecord { count: number; resetAt: number; }
const rateLimitStore = new Map<string, RateLimitRecord>();

function checkRateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const rec = rateLimitStore.get(key);
  if (!rec || now > rec.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (rec.count >= max) return false;
  rec.count++;
  return true;
}

function getClientIP(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "unknown"
  );
}

// ── In-memory venue context cache ─────────────────────────────────────────────
let cachedPlatformContext: string | null = null;
let contextCacheTimestamp = 0;
const CACHE_DURATION_MS = 1000 * 60 * 15; // 15 minutes

async function getPlatformContext() {
  if (cachedPlatformContext && Date.now() - contextCacheTimestamp < CACHE_DURATION_MS) {
    return cachedPlatformContext;
  }
  try {
    const [blogsSnap, usersSnap] = await Promise.all([
      adminDb.collection("blogs").where("status", "==", "published").limit(5).get(),
      adminDb.collection("users").where("role",   "==", "host").limit(5).get(),
    ]);
    const safeBlogs = blogsSnap.docs.map(d => {
      const b = d.data();
      return `- "${b.title}" | Category: ${b.category || "General"} | Link: /blog/${b.slug}`;
    }).join("\n");
    const safeHosts = usersSnap.docs.map(d => {
      const u = d.data();
      return `- ${u.displayName || u.firstName || "Verified Host"} (Joined: ${u.createdAt ? "Recently" : "Legacy Partner"})`;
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
        let ref = adminDb.collection("venues").where("status", "==", "active");
        if (city)     ref = ref.where("city",     "==", city);
        if (category) ref = ref.where("category", "==", category);
        const snap = await ref.limit(15).get();
        let venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
        if (maxGuests > 0)           venues = venues.filter(v => Number(v.maxGuestCapacity || v.capacity || 0) >= maxGuests);
        if (maxBudget < 999_999_999) venues = venues.filter(v => Number(v.price || 0) <= maxBudget);
        if (!venues.length) return JSON.stringify({ found: 0, message: "No venues found matching those criteria." });
        return JSON.stringify({
          found: venues.length,
          venues: venues.slice(0, 5).map(v => ({
            id: v.id, name: v.propertyName, slug: v.slug, category: v.category,
            city: v.city, price: v.price,
            minGuestCapacity: v.minGuestCapacity || v.capacity || 1,
            maxGuestCapacity: v.maxGuestCapacity || v.capacity || 100,
            rating: v.rating || 0, url: `/venues/${v.slug}`,
          })),
        });
      } catch { return JSON.stringify({ error: "Search failed." }); }
    }
    case "get_venue_details": {
      try {
        if (!args.venueId) return JSON.stringify({ error: "No venue ID." });
        const snap = await adminDb.collection("venues").doc(String(args.venueId)).get();
        if (!snap.exists) return JSON.stringify({ error: "Venue not found." });
        const v = snap.data() as Venue;
        return JSON.stringify({
          name: v.propertyName, category: v.category, city: v.city, price: v.price,
          minGuestCapacity: v.minGuestCapacity || v.capacity || 1,
          maxGuestCapacity: v.maxGuestCapacity || v.capacity || 100,
          amenities: v.amenities || [], description: v.aiDescription || v.description || "",
          url: `/venues/${v.slug}`,
        });
      } catch { return JSON.stringify({ error: "Could not fetch venue details." }); }
    }
    case "check_availability": {
      try {
        if (!args.venueId || !args.date) return JSON.stringify({ error: "Missing venue or date." });
        const snap = await adminDb.collection("bookings")
          .where("venueId",   "==", String(args.venueId))
          .where("eventDate", "==", String(args.date))
          .where("status",    "in", ["slot_locked","utr_submitted","confirmed"])
          .get();
        return JSON.stringify({
          available: snap.empty, date: args.date,
          message: snap.empty ? `Available on ${args.date}.` : `Already booked on ${args.date}.`,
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
  // FIX P1-1: Rate limiting — 20 requests per hour per IP
  const ip = getClientIP(req);
  if (!checkRateLimit(ip, 20, 60 * 60 * 1000)) {
    return new Response(
      JSON.stringify({ error: "Rate limit reached. Please wait before sending more messages." }),
      { status: 429 }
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
      .map(m => ({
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
- Advance: 20% non-refundable advance to lock the slot. Balance paid on event day.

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
              const venueContexts: VenueContext[] = await Promise.all(
                venueList.map(async (v) => {
                  const snap = await adminDb.collection("venues").doc(v.id).get().catch(() => null);
                  const d    = snap?.data() || {};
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
                })
              );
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
        } catch (err) {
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
  } catch (err) {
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
