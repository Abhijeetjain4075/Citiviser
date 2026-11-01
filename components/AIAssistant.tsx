"use client";
import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  X, Send, ChevronDown, MapPin, 
  Loader2, ExternalLink, Mic, MicOff, Calculator, Bot, Trash2
} from "lucide-react";
import { formatINR } from "@/lib/utils";
import { toast } from "@/components/Toast";
import type { AgentResult, PriceSuggestionResult } from "@/lib/groq";

// ── Types ─────────────────────────────────────────────────────────────────────
interface VenueCard { id: string; name: string; slug: string; }
type MessageRole = "user" | "assistant" | "system";

interface Message {
  id:                 string;
  role:               MessageRole;
  text:               string;
  toolLabel?:         string;       
  venues?:            VenueCard[];     
  agentResult?:       AgentResult;    
  priceSuggestion?: PriceSuggestionResult;
  isStreaming?:       boolean;
}

const SUGGESTIONS = [
  "Find a farmhouse in Jaipur for 200 guests",
  "What's the booking process?",
  "Best banquet halls under ₹50,000?",
  "Can you suggest a price to discuss with the host?",
];

const INITIAL_MESSAGE: Message = {
  id: "welcome",
  role: "assistant",
  text: "Hi, I'm Civi, Citiviser's AI assistant. I can help you explore published listings and understand how to request a quote. A listing does not guarantee availability, and only the host can confirm prices or a booking. What are you looking for?",
};

// ── UI Components ─────────────────────────────────────────────────────────────
function Dots() {
  return (
    <span className="inline-flex items-center gap-1">
      {[0, 1, 2].map(i => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  );
}

function AgentCard({ result }: { result: AgentResult }) {
  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-slate-500 font-semibold italic">{result.summary}</p>
      {result.recommendations.map(rec => (
        <Link key={rec.venueId} href={`/venues/${rec.slug}`} className="flex items-start gap-2 p-2.5 bg-white border border-slate-200 rounded-xl hover:border-[#0A4D92]/40 hover:bg-[#0A4D92]/5 transition-all group shadow-sm">
          <span className="w-5 h-5 rounded-full bg-[#0A4D92]/10 text-[#0A4D92] text-[0.65rem] font-black flex items-center justify-center flex-shrink-0 mt-0.5">{rec.rank}</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-900 leading-snug group-hover:text-[#0A4D92] transition-colors">{rec.name}</p>
            <p className="text-[0.65rem] text-slate-500 mt-0.5">{rec.priceNote}</p>
            <p className="text-[0.6rem] text-slate-400 mt-0.5 line-clamp-1">{rec.reasoning}</p>
          </div>
          <ExternalLink className="w-3 h-3 text-slate-400 group-hover:text-[#0A4D92] flex-shrink-0 mt-0.5" />
        </Link>
      ))}
      <p className="text-[0.65rem] text-[#0A4D92] font-semibold">{result.nextStep}</p>
    </div>
  );
}

function PriceSuggestionCard({ result }: { result: PriceSuggestionResult }) {
  return (
    <div className="mt-2 p-3 border border-blue-200 bg-blue-50 rounded-xl shadow-sm">
      <div className="flex items-center gap-2 mb-1.5">
        <Calculator className="w-4 h-4 text-blue-700" />
        <span className="text-xs font-bold uppercase tracking-wider">Illustrative price suggestion</span>
      </div>
      <p className="text-lg font-black text-slate-900 mb-1">{formatINR(result.suggestedPrice)}</p>
      <p className="text-xs text-slate-600 leading-relaxed">{result.message}</p>
    </div>
  );
}

function VenueChips({ venues }: { venues: VenueCard[] }) {
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {venues.map(v => (
        <Link key={v.id} href={`/venues/${v.slug}`} className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0A4D92]/10 text-[#0A4D92] text-[0.65rem] font-bold rounded-full hover:bg-[#0A4D92]/20 transition-colors">
          <MapPin className="w-2.5 h-2.5" /> {v.name}
        </Link>
      ))}
    </div>
  );
}

const Bubble = React.memo(({ msg, onQuickReply }: { msg: Message, onQuickReply: (text: string) => void }) => {
  const isUser = msg.role === "user";

  return (
    <div className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#0A4D92] to-[#F26B21] flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
          <Bot className="w-3.5 h-3.5 text-white" />
        </div>
      )}

      <div className={`max-w-[85%] ${isUser ? "items-end" : "items-start"} flex flex-col`}>
        {msg.toolLabel && (
          <div className="flex items-center gap-1.5 text-[0.65rem] font-bold text-[#F26B21] mb-1.5 px-1 animate-pulse">
            <Loader2 className="w-3 h-3 animate-spin" /> {msg.toolLabel}
          </div>
        )}

        <div className={`px-3 py-2.5 text-sm leading-relaxed shadow-sm ${
          isUser ? "bg-[#0A4D92] text-white rounded-2xl rounded-tr-sm" : "bg-white border border-slate-200 text-slate-800 rounded-2xl rounded-tl-sm whitespace-pre-wrap"
        }`}>
          {msg.text || (msg.isStreaming ? <Dots /> : "")}
        </div>

        {msg.venues && msg.venues.length > 0 && <VenueChips venues={msg.venues} />}
        {msg.agentResult && msg.agentResult.recommendations.length > 0 && <AgentCard result={msg.agentResult} />}
        {msg.priceSuggestion && <PriceSuggestionCard result={msg.priceSuggestion} />}
      </div>
    </div>
  );
});
Bubble.displayName = "Bubble";
// ── Main Component ────────────────────────────────────────────────────────────
export default function AIAssistant() {
  const assistantRootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Modal overlays must isolate all non-modal floating UI from pointer,
  // keyboard and assistive-technology interaction. Mutating only this scoped
  // wrapper avoids a React state update for every unrelated DOM insertion.
  useEffect(() => {
    const syncModalIsolation = (filterDrawerOpen?: boolean) => {
      const root = assistantRootRef.current;
      if (!root) return;

      const otherActiveModal = Array.from(
        document.querySelectorAll<HTMLElement>('[aria-modal="true"]'),
      ).some((modal) => {
        // The filter drawer's committed React state is authoritative when a
        // state signal is supplied. Ignore its stale transition frame.
        if (
          filterDrawerOpen !== undefined &&
          modal.getAttribute("aria-label") === "Filter options"
        ) {
          return false;
        }
        return (
          !modal.hidden &&
          modal.getClientRects().length > 0 &&
          getComputedStyle(modal).visibility !== "hidden"
        );
      });
      const activeModal = otherActiveModal || filterDrawerOpen === true;
      // This observer watches the `hidden` attribute too. Keep the write
      // idempotent so changing this root cannot recursively wake the observer.
      if (root.hidden !== activeModal) {
        root.hidden = activeModal;
      }

      if (activeModal) {
        root.setAttribute("aria-hidden", "true");
        root.setAttribute("inert", "");

        const activeElement = document.activeElement;
        if (activeElement instanceof HTMLElement && root.contains(activeElement)) {
          activeElement.blur();
        }
      } else {
        root.removeAttribute("aria-hidden");
        root.removeAttribute("inert");
      }
    };

    // Defer DOM reads until React has committed the state update that opened
    // or closed a modal. Coalesce mutation bursts into one animation frame.
    let scheduledFrame: number | null = null;
    const scheduleModalIsolationSync = () => {
      // Coalesce the current mutation burst, but never cancel/restart a frame
      // already queued: continuous unrelated DOM mutations must not starve
      // the reconciliation that restores the assistant after a modal closes.
      if (scheduledFrame !== null) return;
      scheduledFrame = window.requestAnimationFrame(() => {
        scheduledFrame = null;
        syncModalIsolation();
      });
    };

    syncModalIsolation();
    const observer = new MutationObserver(scheduleModalIsolationSync);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-modal", "class", "style", "hidden"],
    });

    // React may commit modal state after the originating DOM mutation batch.
    // A post-event reconciliation guarantees close/open controls also resync.
    document.addEventListener("click", scheduleModalIsolationSync);
    document.addEventListener("focusin", scheduleModalIsolationSync);
    const onModalStateChange = (event: Event) => {
      const detail = (event as CustomEvent<{ filterDrawerOpen?: unknown }>).detail;
      syncModalIsolation(
        typeof detail?.filterDrawerOpen === "boolean"
          ? detail.filterDrawerOpen
          : undefined,
      );
    };
    document.addEventListener("citiviser:modal-state-change", onModalStateChange);

    return () => {
      observer.disconnect();
      document.removeEventListener("click", scheduleModalIsolationSync);
      document.removeEventListener("focusin", scheduleModalIsolationSync);
      document.removeEventListener("citiviser:modal-state-change", onModalStateChange);
      if (scheduledFrame !== null) {
        window.cancelAnimationFrame(scheduledFrame);
      }
    };
  }, []);
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  
  const pathname = usePathname();
  const [dragPos, setDragPos] = useState({ x: 0, y: 0 });
  const isDragging = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const hasDragged = useRef(false);

  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const messageSequence = useRef(0);

  // Memory with 7-day TTL + shape guard (prices/hallucinations must not persist forever).
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("civi_memory_v2");
        localStorage.removeItem("civi_memory"); // legacy key cleanup
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.messages) && Date.now() - Number(parsed.savedAt || 0) < 7 * 24 * 3600 * 1000) {
            const clean = parsed.messages.filter((m: any) => m && typeof m.id === "string" && typeof m.text === "string");
            if (clean.length > 0) setMessages(clean);
          } else {
            localStorage.removeItem("civi_memory_v2");
          }
        }
      } catch (e) { console.error("Memory corrupted, resetting Civi."); }
    }
  }, []);

  // Save sanitised chat with timestamp (SSR safe).
  useEffect(() => {
    if (typeof window !== "undefined" && messages.length > 1) {
      try {
        const sanitizedMessages = messages.map(m => ({ ...m, isStreaming: false, toolLabel: undefined }));
        localStorage.setItem("civi_memory_v2", JSON.stringify({ savedAt: Date.now(), messages: sanitizedMessages.slice(-30) }));
      } catch { /* private-mode quota */ }
    }
  }, [messages]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 100); }, [open]);
  useEffect(() => { return () => { if (abortRef.current) abortRef.current.abort(); }; }, []);

  const clearMemory = () => {
    if (typeof window !== "undefined") { localStorage.removeItem("civi_memory_v2"); localStorage.removeItem("civi_memory"); }
    setMessages([INITIAL_MESSAGE]);
  };

  const updateLastMessage = useCallback((updater: (msg: Message) => Message) => {
    setMessages(prev => {
      const copy = [...prev];
      copy[copy.length - 1] = updater(copy[copy.length - 1]);
      return copy;
    });
  }, []);

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = `${Math.min(e.target.scrollHeight, 100)}px`;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    isDragging.current = true;
    hasDragged.current = false;
    dragStart.current = { x: e.clientX - dragPos.x, y: e.clientY - dragPos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!isDragging.current || typeof window === "undefined") return;
    hasDragged.current = true;
    
    let newX = e.clientX - dragStart.current.x;
    let newY = e.clientY - dragStart.current.y;
    const maxLeft = -window.innerWidth + 80;
    const maxUp = -window.innerHeight + 80;
    
    if (newX > 10) newX = 10;
    if (newX < maxLeft) newX = maxLeft; 
    if (newY > 10) newY = 10;
    if (newY < maxUp) newY = maxUp; 

    setDragPos({ x: newX, y: newY });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    isDragging.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleIconClick = () => {
    if (hasDragged.current) { hasDragged.current = false; return; }
    setOpen(v => !v);
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return toast.info("Voice search is not supported in this browser — please type instead.");

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = 'en-IN';
    recognition.interimResults = true;
    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results).map((result: any) => result[0].transcript).join('');
      setInput(transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };
    const handleSubmit = async (text: string) => {
    if (!text.trim() || loading) return;
    if (isListening) recognitionRef.current?.stop();
    if (inputRef.current) inputRef.current.style.height = 'auto';

    const sequence = ++messageSequence.current;
    const userMsg: Message = { id: `u-${sequence}`, role: "user", text: text.trim() };
    const assistantMsg: Message = { id: `a-${sequence}`, role: "assistant", text: "", isStreaming: true };

    setMessages(prev => [...prev, userMsg, assistantMsg]);
    setInput("");
    setLoading(true);

    // 🛠️ THE FLAWLESS INTENT ROUTER
    // 1. Is it a conversational question?
    const isQuestion = /^(how|what|why|where|when|who|can|is|does|do|will)\b/i.test(text.trim()) || /how to/i.test(text);

    // 2. Are they explicitly asking to discover NEW venues?
    const isExplicitSearch = /(find|search|recommend|look for|show me).*(venue|banquet|farmhouse|resort|hotel|lawn|hall|tent|marriage)/i.test(text);

    // 3. Are we on a venue details page?
    const isOnVenuePage = pathname.includes('/venues/');

    // 4. Make the Routing Decision
    let isSearchRequest = false;
    if (isQuestion) {
      isSearchRequest = false; 
    } else if (isOnVenuePage) {
      isSearchRequest = isExplicitSearch;
    } else {
      isSearchRequest = isExplicitSearch || /(hotel|banquet|farmhouse|resort|venue|lawn)/i.test(text);
    }

    const apiEndpoint = isSearchRequest ? "/api/agent-search" : "/api/ai-chat";

    try {
      abortRef.current = new AbortController();
      if (isSearchRequest) {
        updateLastMessage(m => ({ ...m, toolLabel: "Civi is searching venues…" }));
        const res = await fetch(apiEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text, pageContext: pathname }),
        });
        if (res.status === 429) {
          updateLastMessage(m => ({ ...m, text: "Slow down — too many searches right now. Please wait a minute and try again.", isStreaming: false, toolLabel: undefined }));
          setLoading(false);
          return;
        }
        if (!res.ok) {
          updateLastMessage(m => ({ ...m, text: "Search is temporarily unavailable. Please try again in a moment.", isStreaming: false, toolLabel: undefined }));
          setLoading(false);
          return;
        }
        const result = await res.json() as AgentResult;
        updateLastMessage(m => ({ ...m, text: result.summary, isStreaming: false, toolLabel: undefined, agentResult: result }));
        setLoading(false);
        return;
      }

      // 🛠️ ENVIRONMENTAL CONTEXT INJECTION
      const environmentalContext = `You are Civi, Citiviser's AI assistant for venue and stay discovery in India. Citiviser currently charges no booking commission.
IMPORTANT CONTEXT: The user is currently viewing this page path on the website: "${pathname}".
If they say "this venue" or "here", they are referring to the venue on that page.
      Be conversational, helpful, and concise. You can summarize published listing information and calculate an illustrative, non-binding price suggestion, but cannot contact a host, negotiate, send an offer, verify a property/payment, or confirm availability or a booking. Say that any suggestion is not sent to the host.
The guest requests a quote; the host sets the final total, availability, and terms. Current checkout calculates a 20% advance from the accepted quote. Payment is made directly to the host; the host manually checks the transfer and confirms the booking. Citiviser does not process or hold guest payments.
If they ask an unrelated question, gently guide them back to venue booking.`;

      const recent = messages.filter(m => m.id !== "welcome").slice(-10);
      const history = [
        { role: "system", content: environmentalContext },
        ...recent.map(m => ({ role: m.role, content: m.text })),
        { role: "user", content: text.trim() }
      ];

      const res = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history, pageContext: pathname }),
        signal: abortRef.current.signal,
      });

      if (res.status === 429) {
        updateLastMessage(m => ({ ...m, text: "Too many chats right now — please wait a minute and retry.", isStreaming: false, toolLabel: undefined }));
        setLoading(false);
        return;
      }
      if (!res.ok || !res.body) throw new Error("Network error");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const chunk of events) {
          const lines = chunk.split("\n");
          const type = lines.find(l => l.startsWith("event:"))?.slice(7).trim();
          const raw = lines.find(l => l.startsWith("data:"))?.slice(6).trim();
          if (!type || !raw) continue;

          try {
            const data = JSON.parse(raw);
            if (type === "tool_start") updateLastMessage(m => ({ ...m, toolLabel: data.label }));
            if (type === "tool_end") updateLastMessage(m => ({ ...m, toolLabel: undefined }));
            if (type === "rag_result") updateLastMessage(m => ({ ...m, venues: data.suggestedVenues ?? [] }));
            if (type === "price_suggestion") updateLastMessage(m => ({ ...m, priceSuggestion: data.result }));
            if (type === "message") {
              updateLastMessage(m => {
                let newText = m.text + (data.text || "");
                if (m.priceSuggestion || m.agentResult || m.venues?.length) {
                  newText = newText.replace(/I'm having trouble connecting to my database right now\. Please try again in a moment\./gi, 
"Here is the updated offer:");
                  newText = newText.replace(/Connection error\. Please try again\./gi, "");
                }
                return { ...m, text: newText, isStreaming: false };
              });
            }
          } catch { /* Ignore malformed SSE */ }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateLastMessage(m => {
           if (m.priceSuggestion || m.agentResult) return { ...m, isStreaming: false, toolLabel: undefined };
           return { ...m, text: "Oops, my connection to the Citiviser database just blinked! 🔌 Let me reconnect. Could you try sending that one more time?", isStreaming: false, toolLabel: undefined };
        });
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  const nudgeFab = (dx: number, dy: number) => {
    if (typeof window === "undefined") return;
    const maxLeft = -window.innerWidth + 80;
    const maxUp = -window.innerHeight + 80;
    setDragPos((p) => ({
      x: Math.min(10, Math.max(maxLeft, p.x + dx)),
      y: Math.min(10, Math.max(maxUp, p.y + dy)),
    }));
  };

  return (
    <div
      ref={assistantRootRef}
      id="citiviser-ai-assistant"
    >
      <div style={{ transform: `translate(${dragPos.x}px, ${dragPos.y}px)` }} className="fixed bottom-[130px] right-5 md:bottom-28 md:right-10 z-[9999] touch-pan-y">
        <button onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onClick={handleIconClick} aria-label={open ? "Close AI assistant" : "Open AI assistant. Focused: arrow keys reposition."} onKeyDown={(e) => {
          const step = 24;
          if (e.key === "ArrowLeft") { e.preventDefault(); nudgeFab(-step, 0); }
          else if (e.key === "ArrowRight") { e.preventDefault(); nudgeFab(step, 0); }
          else if (e.key === "ArrowUp") { e.preventDefault(); nudgeFab(0, -step); }
          else if (e.key === "ArrowDown") { e.preventDefault(); nudgeFab(0, step); }
        }} className={`w-14 h-14 rounded-full shadow-[0_10px_30px_rgba(10,77,146,0.3)] flex items-center justify-center transition-colors border-2 border-white cursor-grab active:cursor-grabbing ${open ? "bg-slate-800 rotate-180" : "bg-gradient-to-br from-[#0A4D92] to-[#F26B21] float-like-a-bird"}`}>
          {open ? <ChevronDown className="w-5 h-5 text-white" aria-hidden="true" /> : <Bot className="w-7 h-7 text-white" aria-hidden="true" />}
          {!open && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F26B21] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-4 w-4 bg-[#F26B21] border-2 border-white"></span>
            </span>
          )}
        </button>
      </div>

      {open && (
        <div className="fixed bottom-[130px] right-5 md:bottom-28 md:right-10 z-[9999] w-[min(380px,calc(100vw-2.5rem))] flex flex-col bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-bottom-5">
          <div className="bg-gradient-to-r from-slate-900 to-[#0A4D92] p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-white/20 to-white/5 flex items-center justify-center backdrop-blur-md border border-white/10 shadow-inner">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <h3 className="font-black text-lg tracking-wide text-white leading-none">Civi</h3>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 1 && (
                <button onClick={clearMemory} title="Start new chat" className="p-1.5 rounded-full hover:bg-white/20 transition-colors">
                  <Trash2 className="w-4 h-4 text-white/80 hover:text-white" />
                </button>
              )}
              <button onClick={() => setOpen(false)} className="p-1.5 rounded-full hover:bg-white/20 transition-colors">
                <X className="w-5 h-5 text-white" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50 min-h-[350px] max-h-[60vh]">
            {messages.map(msg => <Bubble key={msg.id} msg={msg} onQuickReply={handleSubmit} />)}
            <div ref={bottomRef} />
          </div>

          {messages.length === 1 && (
            <div className="px-3 pb-3 bg-slate-50 flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
              {SUGGESTIONS.map(s => (
                <button key={s} onClick={() => handleSubmit(s)} className="text-[0.65rem] font-bold px-3 py-1.5 bg-white border border-slate-200 rounded-full text-slate-600 hover:border-[#0A4D92] hover:text-[#0A4D92] transition-colors shadow-sm">
                  {s}
                </button>
              ))}
            </div>
          )}

          <p className="px-4 pt-2 text-[11px] text-slate-400">AI may be wrong — confirm price and availability with the host before paying.</p>
          <div className="bg-white p-3 flex items-end gap-2 border-t border-slate-200">
            <button onClick={toggleListening} className={`p-2.5 rounded-xl transition-colors ${isListening ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`} title="Voice Search">
              {isListening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <textarea 
              ref={inputRef} 
              value={input} 
              onChange={handleInput} 
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(input); } }} 
              placeholder={isListening ? "Listening..." : (pathname.includes('/venues/') ? "Ask about this venue..." : "Ask Civi to find listings or suggest a price...") }
              disabled={loading} 
              rows={1} 
              className="flex-1 text-sm bg-slate-100 rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-[#0A4D92]/30 placeholder:text-slate-400 disabled:opacity-50 resize-none overflow-hidden" 
            />
            <button onClick={() => handleSubmit(input)} disabled={!input.trim() || loading} className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0A4D92] to-[#F26B21] flex items-center justify-center flex-shrink-0 disabled:opacity-40 hover:shadow-lg transition-all">
              {loading ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Send className="w-4 h-4 text-white ml-0.5" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
