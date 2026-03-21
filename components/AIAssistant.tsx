"use client";
// components/AIAssistant.tsx — Floating Groq-powered AI chat widget
// ─────────────────────────────────────────────────────────────────────────────
// Upgraded Features:
//   ✅ Streaming SSE responses (Fixed text accumulation)
//   ✅ Function calling & Live Tool Indicators
//   ✅ RAG & Agentic search routing (Fixed logic)
//   ✅ Voice Input (Web Speech API optimized for Indian English/Hinglish)
//   ✅ Smart Negotiation UI support
//   ✅ Safe Tailwind Hex Colors (Prevents build errors)
//   ✅ FIXED: TypeScript RefObject Error for Textarea
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Sparkles, X, Send, ChevronDown, MapPin, 
  Loader2, ExternalLink, Mic, MicOff, Handshake, Bot 
} from "lucide-react";
import { formatINR } from "@/lib/utils";
import type { AgentResult, NegotiationResult } from "@/lib/groq";

// ── Types ─────────────────────────────────────────────────────────────────────
interface VenueCard { id: string; name: string; slug: string; }
type MessageRole = "user" | "assistant";

interface Message {
  id:                 string;
  role:               MessageRole;
  text:               string;
  toolLabel?:         string;       
  venues?:            VenueCard[];     
  agentResult?:       AgentResult;    
  negotiationResult?: NegotiationResult; // NEW: Negotiation support
  isStreaming?:       boolean;
}

const SUGGESTIONS = [
  "Find a farmhouse in Jaipur for 200 guests",
  "What's the booking process?",
  "Best banquet halls under ₹50,000?",
  "Can I negotiate the price of Grand Palace?",
];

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
        <Link key={rec.venueId} href={`/venues/${rec.slug}`} className="flex items-start gap-2 p-2.5 bg-white border border-slate-200 rounded-xl hover:border-[#0A4D92]/40 hover:bg-[#0A4D92]/5 transition-all group">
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

function NegotiationCard({ result }: { result: NegotiationResult }) {
  const isAccepted = result.status === "accepted";
  const isRejected = result.status === "rejected";
  
  return (
    <div className={`mt-2 p-3 border rounded-xl ${isAccepted ? 'bg-green-50 border-green-200' : isRejected ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
      <div className="flex items-center gap-2 mb-1.5">
        <Handshake className={`w-4 h-4 ${isAccepted ? 'text-green-600' : isRejected ? 'text-red-600' : 'text-amber-600'}`} />
        <span className="text-xs font-bold uppercase tracking-wider">
          {isAccepted ? "Offer Accepted!" : isRejected ? "Offer Declined" : "Counter Offer"}
        </span>
      </div>
      <p className="text-lg font-black text-slate-900 mb-1">{formatINR(result.finalPrice)}<span className="text-xs text-slate-500 font-normal">/day</span></p>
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

function Bubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";

  return (
    <div className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      {!isUser && (
        <div className="w-6 h-6 rounded-full bg-gradient-to-br from-[#0A4D92] to-blue-500 flex items-center justify-center flex-shrink-0 mt-0.5 shadow-sm">
          <Sparkles className="w-3 h-3 text-white" />
        </div>
      )}

      <div className={`max-w-[85%] ${isUser ? "items-end" : "items-start"} flex flex-col`}>
        {msg.toolLabel && (
          <div className="flex items-center gap-1.5 text-[0.65rem] font-bold text-[#0A4D92] mb-1.5 px-1 animate-pulse">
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
        {msg.negotiationResult && <NegotiationCard result={msg.negotiationResult} />}
      </div>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function AIAssistant() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{
    id: "welcome",
    role: "assistant",
    text: "Hi! I'm Citi, your AI venue assistant 🏛️\n\nI can find venues, check availability, negotiate prices, and guide you through booking. What are you looking for?",
  }]);

  const bottomRef = useRef<HTMLDivElement>(null);
  
  // 🔥 FIXED: This must be HTMLTextAreaElement, not HTMLInputElement!
  const inputRef = useRef<HTMLTextAreaElement>(null);
  
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);
  useEffect(() => { if (open) setTimeout(() => inputRef.current?.focus(), 100); }, [open]);

  const updateLastMessage = useCallback((updater: (msg: Message) => Message) => {
    setMessages(prev => {
      const copy = [...prev];
      copy[copy.length - 1] = updater(copy[copy.length - 1]);
      return copy;
    });
  }, []);

  // ── Voice Search ────────────────────────────────────────────────────────────
  const toggleListening = () => {
    if (isListening) return; // Stop handled automatically by API
    
    // Check for browser support
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return alert("Voice search is not supported in this browser.");

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN'; // Optimized for Indian English/Hinglish
    recognition.interimResults = true;

    recognition.onstart = () => setIsListening(true);
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results)
        .map((result: any) => result[0].transcript)
        .join('');
      setInput(transcript);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  // ── Smart API Routing ───────────────────────────────────────────────────────
  const handleSubmit = async (text: string) => {
    if (!text.trim() || loading) return;
    setIsListening(false); // Stop mic if running

    const userMsg: Message = { id: `u-${Date.now()}`, role: "user", text: text.trim() };
    const assistantMsg: Message = { id: `a-${Date.now()}`, role: "assistant", text: "", isStreaming: true };

    setMessages(prev => [...prev, userMsg, assistantMsg]);
    setInput("");
    setLoading(true);

    // Smarter Routing Logic: Only send to Agent if they explicitly want to "find/search" a venue
    const isSearchRequest = /(find|search|recommend|look for|book).*(venue|banquet|farmhouse|resort|hotel|lawn|hall)/i.test(text);
    const apiEndpoint = isSearchRequest ? "/api/agent-search" : "/api/ai-chat";

    try {
      abortRef.current = new AbortController();

      if (isSearchRequest) {
        updateLastMessage(m => ({ ...m, toolLabel: "Agent searching venues…" }));
        const res = await fetch(apiEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text }),
        });
        const result = await res.json() as AgentResult;
        updateLastMessage(m => ({
          ...m, text: result.summary, isStreaming: false, toolLabel: undefined, agentResult: result,
        }));
        setLoading(false);
        return;
      }

      // Standard Chat / Streaming Response / RAG / Negotiation
      const history = [...messages.filter(m => m.id !== "welcome"), userMsg].map(m => ({ role: m.role, content: m.text }));
      
      const res = await fetch(apiEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: abortRef.current.signal,
      });

      if (!res.body) throw new Error("Network error");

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
            
            if (type === "rag_result") {
              updateLastMessage(m => ({ ...m, venues: data.suggestedVenues ?? [] }));
            }
            if (type === "negotiation_result") {
              updateLastMessage(m => ({ ...m, negotiationResult: data.result }));
            }

            if (type === "message") {
              updateLastMessage(m => ({
                ...m,
                text: m.text + (data.text || ""), 
                isStreaming: false,
              }));
            }
          } catch { /* Ignore malformed SSE */ }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        updateLastMessage(m => ({ ...m, text: "Connection error. Please try again.", isStreaming: false, toolLabel: undefined }));
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(v => !v)}
        className={`fixed bottom-6 right-6 z-[150] w-14 h-14 rounded-full shadow-2xl flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${
          open ? "bg-slate-800 rotate-180" : "bg-gradient-to-br from-[#0A4D92] to-blue-600"
        }`}
      >
        {open ? <ChevronDown className="w-5 h-5 text-white" /> : <Sparkles className="w-6 h-6 text-white" />}
      </button>

      {open && (
        <div className="fixed bottom-24 right-4 z-[150] w-[min(380px,calc(100vw-2rem))] flex flex-col bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in slide-in-from-bottom-5">
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 to-[#0A4D92] p-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center backdrop-blur-sm">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="font-black text-sm text-white leading-none">Citi AI</p>
                <p className="text-[0.65rem] text-white/70 font-medium mt-0.5">Powered by Groq</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} className="p-1.5 rounded-full hover:bg-white/20 transition-colors">
              <X className="w-4 h-4 text-white" />
            </button>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50 min-h-[300px] max-h-[60vh]">
            {messages.map(msg => <Bubble key={msg.id} msg={msg} />)}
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

          {/* Input Area */}
          <div className="bg-white p-3 flex items-end gap-2 border-t border-slate-200">
            <button 
              onClick={toggleListening}
              className={`p-2.5 rounded-xl transition-colors ${isListening ? 'bg-red-100 text-red-600 animate-pulse' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
              title="Voice Search"
            >
              {isListening ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSubmit(input); } }}
              placeholder={isListening ? "Listening..." : "Ask about venues, booking..."}
              disabled={loading}
              rows={1}
              className="flex-1 text-sm bg-slate-100 rounded-xl px-3.5 py-2.5 outline-none focus:ring-2 focus:ring-[#0A4D92]/30 placeholder:text-slate-400 disabled:opacity-50 resize-none max-h-24"
            />
            <button
              onClick={() => handleSubmit(input)}
              disabled={!input.trim() || loading}
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0A4D92] to-blue-600 flex items-center justify-center flex-shrink-0 disabled:opacity-40 hover:shadow-md transition-all"
            >
              {loading ? <Loader2 className="w-4 h-4 text-white animate-spin" /> : <Send className="w-4 h-4 text-white ml-0.5" />}
            </button>
          </div>
        </div>
      )}
    </>
  );
    }
              

