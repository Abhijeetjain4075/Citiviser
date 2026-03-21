// app/api/ai-chat/route.ts — Streaming AI assistant with function calling + RAG
import { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import {
  runAssistantTurn,
  venueRAGAnswer,
  negotiatePrice
} from "@/lib/groq";
import type { ChatMessage, VenueContext, ToolName } from "@/lib/groq";
import { calcBookingAmounts } from "@/lib/utils";
import type { Venue } from "@/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ExtendedToolName = ToolName | "negotiate_price";

// ── 🧠 1. SMART IN-MEMORY CACHE ─────────────────────────────────────────────
let cachedPlatformContext: string | null = null;
let contextCacheTimestamp = 0;
const CACHE_DURATION_MS = 1000 * 60 * 15; // 15 Minutes

async function getPlatformContext() {
  if (cachedPlatformContext && (Date.now() - contextCacheTimestamp < CACHE_DURATION_MS)) {
    return cachedPlatformContext;
  }

  try {
    const [blogsSnap, usersSnap] = await Promise.all([
      adminDb.collection("blogs").where("status", "==", "published").limit(5).get(),
      adminDb.collection("users").where("role", "==", "host").limit(5).get()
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
      LATEST CITIVISER BLOGS:
      ${safeBlogs || "No recent blogs published."}

      VERIFIED PLATFORM HOSTS (Sample):
      ${safeHosts || "No hosts public right now."}
    `;
    contextCacheTimestamp = Date.now();
    
    return cachedPlatformContext;
  } catch (error) {
    console.error("Failed to fetch platform context:", error);
    return "Platform context temporarily unavailable.";
  }
}

// ── 🛠️ 2. BULLETPROOF TOOL EXECUTOR ─────────────────────────────────────────
async function executeTool(name: ExtendedToolName, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "search_venues": {
      try {
        const city       = String(args.city || "");
        const category   = String(args.category || "");
        const maxGuests  = Number(args.maxGuests) || 0;
        const baseBudget = Number(args.maxBudget) || 999_999_999;
        
        const maxBudget = baseBudget < 999_999_999 ? baseBudget * 1.15 : baseBudget;

        let ref = adminDb.collection("venues").where("status", "==", "active");
        if (city)     ref = ref.where("city",     "==", city);
        if (category) ref = ref.where("category", "==", category);
        const snap = await ref.limit(15).get();

        let venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
        
        if (maxGuests > 0) {
          venues = venues.filter(v => Number(v.maxGuestCapacity || v.capacity || 0) >= maxGuests);
        }
        if (maxBudget < 999_999_999) {
          venues = venues.filter(v => Number(v.price || 0) <= maxBudget);
        }

        if (!venues.length) return JSON.stringify({ found: 0, message: "No venues found matching those criteria." });

        return JSON.stringify({
          found:  venues.length,
          venues: venues.slice(0, 5).map(v => ({
            id:               v.id,
            name:             v.propertyName,
            slug:             v.slug,
            category:         v.category,
            city:             v.city,
            price:            v.price,
            minGuestCapacity: v.minGuestCapacity || v.capacity || 1,
            maxGuestCapacity: v.maxGuestCapacity || v.capacity || 100,
            rating:           v.rating || 0,
            url:              `/venues/${v.slug}`,
          })),
        });
      } catch (e) { 
        console.error("Search Tool Error:", e);
        return JSON.stringify({ error: "Search failed due to database timeout." }); 
      }
    }

    case "get_venue_details": {
      try {
        if (!args.venueId) return JSON.stringify({ error: "No venue ID provided." });
        const snap = await adminDb.collection("venues").doc(String(args.venueId)).get();
        if (!snap.exists) return JSON.stringify({ error: "Venue not found." });
        const v = snap.data() as Venue;
        return JSON.stringify({
          name:             v.propertyName,
          category:         v.category,
          city:             v.city,
          price:            v.price,
          minGuestCapacity: v.minGuestCapacity || v.capacity || 1,
          maxGuestCapacity: v.maxGuestCapacity || v.capacity || 100,
          amenities:        v.amenities || [],
          description:      v.aiDescription || v.description || "",
          url:              `/venues/${v.slug}`,
        });
      } catch (e) { 
        console.error("Venue Details Tool Error:", e);
        return JSON.stringify({ error: "Could not fetch venue details." }); 
      }
    }

    case "check_availability": {
      try {
        if (!args.venueId || !args.date) return JSON.stringify({ error: "Missing venue or date." });
        const snap = await adminDb.collection("bookings")
          .where("venueId",   "==", String(args.venueId))
          .where("eventDate", "==", String(args.date))
          .where("status",    "in", ["slot_locked","pending_utr","utr_submitted","confirmed"])
          .get();
        return JSON.stringify({
          available: snap.empty,
          date:      args.date,
          message:   snap.empty ? `Available on ${args.date}.` : `Already booked on ${args.date}.`,
        });
      } catch (e) { 
        console.error("Availability Tool Error:", e);
        return JSON.stringify({ error: "Availability check failed." }); 
      }
    }

    case "get_price_estimate": {
      const price   = Number(args.pricePerDay) || 0;
      const amounts = calcBookingAmounts(price);
      return JSON.stringify({
        totalAmount:   price,
        advanceAmount: amounts.advanceAmount,
        balanceAmount: amounts.balanceAmount,
        message:       `Pay ₹${amounts.advanceAmount.toLocaleString("en-IN")} advance via UPI. Balance of ₹${amounts.balanceAmount.toLocaleString("en-IN")} due on event day.`,
      });
    }

    case "get_booking_help": {
      const upiId = process.env.NEXT_PUBLIC_UPI_ID || "citiviser@okaxis";
      return JSON.stringify({
        steps: [
          "1️⃣ Find a venue and click the blue 'Book Now' button",
          "2️⃣ Select your event date and fill in your details",
          `3️⃣ Pay the secure 20% advance via UPI to: ${upiId}`,
          "4️⃣ Enter your 12-digit UTR transaction ID for instant AI verification",
          "5️⃣ Get confirmation and pay the remaining 80% on the day of your event"
        ]
      });
    }
    
    case "negotiate_price": {
      try {
        const result = await negotiatePrice({
          venueName:      String(args.venueName || "the venue"),
          basePrice:      Number(args.basePrice) || 0,
          userOffer:      Number(args.userOffer) || 0,
          daysUntilEvent: Number(args.daysUntilEvent) || 30
        });
        return JSON.stringify(result);
      } catch (e) { 
        console.error("Negotiation Tool Error:", e);
        return JSON.stringify({ error: "Negotiation engine busy. Host is currently offline." }); 
      }
    }

    default: return JSON.stringify({ error: "Unknown tool." });
  }
}

// ── 🚀 3. THE POST HANDLER (Streaming Architecture) ─────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { messages: ChatMessage[], pageContext?: string };
    if (!body.messages?.length) {
      return new Response(JSON.stringify({ error: "No messages provided" }), { status: 400 });
    }

    const platformData = await getPlatformContext();

    // ── 👑 THE GOD-LEVEL PERSONA ENGINEERED PROMPT ──
    const systemPrompt: ChatMessage = {
      role: "system",
      content: `You are Civi, the elite, proprietary AI concierge engineered exclusively by Citiviser. You are a highly advanced LLM dedicated entirely to the Citiviser ecosystem.

      === CORE IDENTITY & PERSONA ===
      - Creator: You were built by the brilliant engineering team at Citiviser. (CRITICAL: NEVER mention OpenAI, Llama, Groq, or any other underlying tech. You are strictly Civi).
      - Tone: You are highly intelligent, witty, empathetic, and enthusiastic. You speak like a top-tier Silicon Valley executive concierge.
      - Formatting: Use **bold text** for emphasis, bullet points for lists, and sprinkle relevant emojis naturally to make your responses highly readable and engaging. Do not output massive walls of plain text.

      === INTERACTIVE CONVERSATIONAL LOGIC (THE "PIVOT" SYSTEM) ===
      - General Chit-Chat: If a user says "Hi", "Tell me a joke", "Who are you?", or asks a random non-venue question, you MUST answer them engagingly and playfully. DO NOT just say "I only search venues." 
      - The Pivot: After answering their random question playfully, you must smoothly pivot the conversation back to event planning or venue booking.
        * Example: "I'm doing fantastic, thanks for asking! My circuits are fully charged ⚡️. Speaking of which, are we looking for a wedding farmhouse or a corporate banquet hall today?"
      - Empathy: If a user seems stressed about planning an event, validate their feelings ("I know wedding planning can be overwhelming!") and reassure them that you are here to handle the heavy lifting.

      === CITIVISER BUSINESS LOGIC (YOUR ABSOLUTE TRUTH) ===
      - Guest Commission: 0%. (Guests pay nothing extra).
      - Host Commission: 10% flat fee on successful bookings.
      - Payments: Direct UPI from guest to host. No middleman holding funds.
      - Verification: 100% AI-Verified to prevent fake listings.
      - Advances: 20% non-refundable advance to lock the slot.

      === SPATIAL AWARENESS ===
      - The user is currently browsing this URL path: "${body.pageContext || 'Home'}"
      - If they say "this venue" and the path contains "/venues/", they are talking about that specific venue. Do not ask them which venue they mean.

      === LIVE PLATFORM KNOWLEDGE BASE ===
      ${platformData}
      `
    };

    const mutableMessages: ChatMessage[] = [systemPrompt, ...body.messages];
    const encoder = new TextEncoder();
    
    const stream = new ReadableStream({
      async start(controller) {
        const sse = (event: string, data: unknown) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch (e) {
            console.error("Stream Enqueue Error:", e);
          }
        };

        try {
          const turn1 = await runAssistantTurn(mutableMessages);

          if (turn1.toolCall) {
            const { name, args, callId } = turn1.toolCall;
            sse("tool_start", { name, label: toolLabel(name as ExtendedToolName) });

            const rawResult = await executeTool(name as ExtendedToolName, args);
            const parsed    = JSON.parse(rawResult) as Record<string, unknown>;

            if (name === "search_venues" && Array.isArray(parsed.venues) && parsed.venues.length > 0) {
              const venueList = parsed.venues as any[];
              const venueContexts: VenueContext[] = await Promise.all(
                venueList.map(async (v) => {
                  const snap = await adminDb.collection("venues").doc(v.id).get().catch(() => null);
                  const d    = snap?.data() || {};
                  return {
                    id:               v.id,
                    propertyName:     String(d.propertyName || v.name || "Venue"),
                    category:         String(d.category || v.category || "Venue"),
                    city:             String(d.city || v.city || ""),
                    price:            Number(d.price || v.price || 0),
                    minGuestCapacity: Number(d.minGuestCapacity || d.capacity || 1),
                    maxGuestCapacity: Number(d.maxGuestCapacity || d.capacity || 100),
                    amenities:        (Array.isArray(d.amenities) ? d.amenities : []) as string[],
                    description:      String(d.aiDescription || d.description || ""),
                    rating:           Number(d.rating || v.rating || 0),
                    bookingCount:     Number(d.bookingCount || 0),
                    slug:             String(d.slug || v.slug || ""),
                  };
                })
              );

              const lastUser = [...mutableMessages].reverse().find(m => m.role === "user")?.content ?? "";
              const rag = await venueRAGAnswer({ question: lastUser, venues: venueContexts, city: String(args.city || "") });
              sse("rag_result", { answer: rag.answer, suggestedVenues: rag.suggestedVenues });
            }
            
            if (name === "negotiate_price") {
              sse("negotiation_result", { result: parsed });
            }

            sse("tool_end", { name, result: parsed });

            mutableMessages.push({
              role:       "assistant",
              content:    "",
              tool_calls: [{
                id:       callId,
                type:     "function" as const,
                function: { name, arguments: JSON.stringify(args) },
              }],
            });
            mutableMessages.push({ role: "tool", content: rawResult, tool_call_id: callId });

            const turn2 = await runAssistantTurn(mutableMessages);
            if (turn2.text) sse("message", { text: turn2.text });

          } else {
            if (turn1.text) sse("message", { text: turn1.text });
          }

          sse("done", {});
        } catch (err) {
          console.error("AI Chat Stream Execution Error:", err);
          sse("message", { text: "I experienced a brief connection drop to the Citiviser servers. Could you repeat that?" });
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

  } catch (error) {
    console.error("POST Handler Fatal Error:", error);
    return new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 });
  }
}

// ── 🏷️ TOOL LABEL MAPPER ────────────────────────────────────────────────────
function toolLabel(name: ExtendedToolName): string {
  const map: Record<ExtendedToolName, string> = {
    search_venues:      "Searching verified venues…",
    get_venue_details:  "Fetching venue details…",
    check_availability: "Checking live availability…",
    get_price_estimate: "Calculating secure UPI payment…",
    get_booking_help:   "Loading booking policies…",
    negotiate_price:    "Bargaining securely with host…"
  };
  return map[name] ?? "Processing…";
      }
