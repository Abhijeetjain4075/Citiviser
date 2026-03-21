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

// Extend tool name locally to include our custom tools
type ExtendedToolName = ToolName | "negotiate_price";

// 🔥 SECURITY HELPER: Strips PII (Personally Identifiable Information)
function sanitizeHostData(host: any) {
  return {
    name: host.displayName || host.firstName || "Verified Host",
    joined: host.createdAt ? "Recently" : "Legacy Partner",
    // Strictly ignoring email, phone, passwords, and banking info
  };
}

// ── Tool executor ─────────────────────────────────────────────────────────────
async function executeTool(name: ExtendedToolName, args: Record<string, unknown>): Promise<string> {
  switch (name) {
    case "search_venues": {
      try {
        const city       = (args.city as string) || "";
        const category   = (args.category as string) || "";
        const maxGuests  = Number(args.maxGuests) || 0;
        const baseBudget = Number(args.maxBudget) || 999_999_999;
        
        // FUZZY SEARCH: Add a 15% buffer to maxBudget to allow for negotiations
        const maxBudget = baseBudget < 999_999_999 ? baseBudget * 1.15 : baseBudget;

        let ref = adminDb.collection("venues").where("status", "==", "active");
        if (city)     ref = ref.where("city",     "==", city);
        if (category) ref = ref.where("category", "==", category);
        const snap = await ref.limit(15).get();

        let venues = snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue));
        
        // 🛠️ CRITICAL FIX: Safe capacity and price mapping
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
            // 🛠️ FIX: Feed the AI the full God-Level capacity range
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

    // 🛠️ NEW: Missing tool added to ensure get_venue_details doesn't crash if called
    case "get_venue_details": {
      try {
        const snap = await adminDb.collection("venues").doc(args.venueId as string).get();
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
        const snap = await adminDb.collection("bookings")
          .where("venueId",   "==", args.venueId as string)
          .where("eventDate", "==", args.date     as string)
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

    // 🛠️ NEW: Missing tool added to ensure get_price_estimate works natively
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
          "1️⃣ Find a venue and click 'Book Now'",
          "2️⃣ Fill in your event details",
          `3️⃣ Pay the secure 20% advance via UPI to: ${upiId}`,
          "4️⃣ Enter your 12-digit UTR transaction ID",
          "5️⃣ Get confirmation and pay the remaining 80% on the day of your event"
        ]
      });
    }
    
    case "negotiate_price": {
      try {
        const result = await negotiatePrice({
          venueName:      (args.venueName as string) || "the venue",
          basePrice:      Number(args.basePrice) || 0,
          userOffer:      Number(args.userOffer) || 0,
          daysUntilEvent: Number(args.daysUntilEvent) || 30
        });
        return JSON.stringify(result);
      } catch (e) { 
        console.error("Negotiation Tool Error:", e);
        return JSON.stringify({ error: "Negotiation engine busy." }); 
      }
    }

    default: return JSON.stringify({ error: "Unknown tool." });
  }
}

// ── POST handler & Context Builder ────────────────────────────────────────────
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as { messages: ChatMessage[] };
    if (!body.messages?.length) {
      return new Response(JSON.stringify({ error: "No messages provided" }), { status: 400 });
    }

    // 🔥 OMNISCIENT SECURE CONTEXT INJECTION
    const [blogsSnap, usersSnap] = await Promise.all([
      adminDb.collection("blogs").where("status", "==", "published").limit(6).get().catch(() => ({ docs: [] })),
      adminDb.collection("users").where("role", "==", "host").limit(10).get().catch(() => ({ docs: [] }))
    ]);

    const safeBlogs = blogsSnap.docs.map(d => {
      const b = d.data();
      return `- "${b.title}" | Category: ${b.category} | Read: /blog/${b.slug}`;
    }).join("\n");

    const safeHosts = usersSnap.docs.map(d => {
      const u = sanitizeHostData(d.data());
      return `- ${u.name} (${u.joined})`;
    }).join("\n");

    // 🛠️ THE GOD-LEVEL SYSTEM PROMPT: Forces AI identity and prevents hallucinations/LLM leakage
    const systemPrompt: ChatMessage = {
      role: "system",
      content: `You are Civi, the highly intelligent, proprietary AI concierge developed exclusively by Citiviser.
      
      IDENTITY & TONE:
      - You are "Civi". You work for Citiviser.
      - NEVER mention Groq, Llama, OpenAI, or any underlying LLM technology. If asked who made you, say "I am Civi, the official AI concierge built by the engineering team at Citiviser."
      - Be warm, helpful, and highly professional. Use formatting (bolding, bullet points, emojis) to make your answers easy to read.

      CRITICAL SECURITY & PLATFORM RULES:
      1. NEVER invent contact details (phone numbers, emails) for venues or hosts. Refuse requests for personal data.
      2. CANCELLATION POLICY: 20% advance is strictly non-refundable to protect our verified hosts.
      3. VERIFICATION: Every venue on Citiviser undergoes a rigorous AI & manual check to ensure zero fake listings.
      4. Always answer questions based ONLY on the context provided by your tools. Do not hallucinate venues.
      
      --- LIVE PLATFORM KNOWLEDGE BASE ---
      LATEST CITIVISER GUIDES & BLOGS:
      ${safeBlogs || "No recent blogs published."}

      VERIFIED PLATFORM HOSTS (Sample):
      ${safeHosts || "No hosts public right now."}
      `
    };

    const mutableMessages: ChatMessage[] = [systemPrompt, ...body.messages];
    const encoder = new TextEncoder();
    
    const stream = new ReadableStream({
      async start(controller) {
        // Safe SSE Sender
        const sse = (event: string, data: unknown) => {
          try {
            controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
          } catch (e) {
            console.error("Stream Enqueue Error:", e);
          }
        };

        try {
          sse("status", { text: "Analyzing request…" });
          const turn1 = await runAssistantTurn(mutableMessages);

          if (turn1.toolCall) {
            const { name, args, callId } = turn1.toolCall;
            sse("tool_start", { name, label: toolLabel(name as ExtendedToolName) });

            // Execute the tool
            const rawResult = await executeTool(name as ExtendedToolName, args);
            const parsed    = JSON.parse(rawResult) as Record<string, unknown>;

            // 🛠️ RAG Injection Fix: Mapped exactly to new VenueContext types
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
                    minGuestCapacity: Number(d.minGuestCapacity || v.minGuestCapacity || d.capacity || 1),
                    maxGuestCapacity: Number(d.maxGuestCapacity || v.maxGuestCapacity || d.capacity || 100),
                    amenities:        (Array.isArray(d.amenities) ? d.amenities : []) as string[],
                    description:      String(d.aiDescription || d.description || ""),
                    rating:           Number(d.rating || v.rating || 0),
                    bookingCount:     Number(d.bookingCount || 0),
                    slug:             String(d.slug || v.slug || ""),
                  };
                })
              );

              const lastUser = [...mutableMessages].reverse().find(m => m.role === "user")?.content ?? "";
              const rag = await venueRAGAnswer({ question: lastUser, venues: venueContexts, city: args.city as string });
              sse("rag_result", { answer: rag.answer, suggestedVenues: rag.suggestedVenues });
            }
            
            // If Negotiation: Trigger UI Card
            if (name === "negotiate_price") {
              sse("negotiation_result", { result: parsed });
            }

            sse("tool_end", { name, result: parsed });

            // Feed tool result back to AI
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

            sse("status", { text: "Preparing response…" });
            const turn2 = await runAssistantTurn(mutableMessages);
            sse("message", { text: turn2.text ?? "" });

          } else {
            sse("message", { text: turn1.text ?? "" });
          }

          sse("done", {});
        } catch (err) {
          console.error("AI Chat Stream Error:", err);
          sse("error", { message: "I encountered a slight glitch in my system. Please try asking again." });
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
    console.error("POST Handler Error:", error);
    return new Response(JSON.stringify({ error: "Bad request" }), { status: 400 });
  }
}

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

