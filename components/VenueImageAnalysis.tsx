"use client";
// components/VenueImageAnalysis.tsx — Multimodal AI image quality checker
// ─────────────────────────────────────────────────────────────────────────────
// Upgraded Features:
//   ✅ API Credit Saver: Caches results so opening/closing the UI doesn't re-bill Groq.
//   ✅ Auto-Run Prop: Can automatically trigger analysis right after upload.
//   ✅ Thumbnail Preview: Shows exactly which image is being graded.
//   ✅ Safe Tailwind Colors: Uses Citiviser brand hex codes to prevent build crashes.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import {
  Sparkles, CheckCircle2, AlertCircle,
  AlertTriangle, Loader2, Eye, ChevronDown, ChevronUp
} from "lucide-react";
import type { ImageAnalysisResult } from "@/lib/groq";

interface Props {
  imageUrl: string;
  autoRun?: boolean; // NEW: Automatically analyze without waiting for a click
}

// ── Score bar ─────────────────────────────────────────────────────────────────
function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? "bg-green-500" : score >= 50 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-slate-200 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ease-out ${color}`}
          style={{ width: `${score}%` }}
        />
      </div>
      <span className={`text-xs font-black w-8 text-right ${
        score >= 80 ? "text-green-600" : score >= 50 ? "text-amber-600" : "text-red-500"
      }`}>{score}</span>
    </div>
  );
}

export default function VenueImageAnalysis({ imageUrl, autoRun = false }: Props) {
  const [result,   setResult]   = useState<ImageAnalysisResult | null>(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");
  const [expanded, setExpanded] = useState(false);
  
  // Ref to ensure autoRun only fires exactly once per component mount
  const hasRun = useRef(false);

  const analyze = useCallback(async () => {
    setLoading(true);
    setError("");
    setExpanded(true); // Open the panel so they can see the loading state

    try {
      const res = await fetch("/api/analyze-image", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify({ imageUrl }),
      });
      const data = await res.json() as ImageAnalysisResult & { error?: string };
      
      if (data.error) throw new Error(data.error);
      
      setResult(data);
      hasRun.current = true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed.");
      setExpanded(false);
    } finally {
      setLoading(false);
    }
  }, [imageUrl]);

  // ── Auto-Run Effect ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (autoRun && !hasRun.current && !loading && !result) {
      analyze();
    }
  }, [autoRun, analyze, loading, result]);

  // ── Smart Toggle (Saves API Credits) ────────────────────────────────────────
  const handleToggleOrAnalyze = () => {
    if (result) {
      // If we already have the result, just open/close the UI. DO NOT call the API again.
      setExpanded(!expanded);
    } else {
      // First time clicking? Call the API.
      analyze();
    }
  };

  return (
    <div className="mt-2 border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm transition-all hover:shadow-md">
      {/* Trigger Button */}
      <button
        onClick={handleToggleOrAnalyze}
        disabled={loading}
        className="w-full flex items-center justify-between px-3 py-3 bg-gradient-to-r from-slate-50 to-white hover:from-slate-100 transition-all disabled:opacity-80"
      >
        <div className="flex items-center gap-3">
          {/* NEW: Thumbnail Preview */}
          <div className="relative w-9 h-9 rounded-lg overflow-hidden border border-slate-200 flex-shrink-0 bg-slate-100">
            {/* `unoptimized` renders the user-supplied URL directly while still
                going through next/image (no remotePatterns failure on hosts the
                optimizer has not been configured for). */}
            <Image src={imageUrl} alt="Venue preview" width={36} height={36} unoptimized className="w-full h-full object-cover" loading="lazy" />
          </div>

          <div className="flex flex-col items-start">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#0A4D92]" />
              <span className="text-sm font-bold text-[#0A4D92]">
                {loading ? "Analysing Vision…" : "AI Image Analysis"}
              </span>
            </div>
            {/* Status Pill */}
            {result && (
              <span className={`text-[0.65rem] font-black px-1.5 py-0.5 mt-0.5 rounded-md uppercase tracking-wider ${
                result.approved ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"
              }`}>
                {result.approved ? "✓ Approved" : "⚠ Needs Fix"}
              </span>
            )}
          </div>
        </div>

        {/* Dynamic Icon */}
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-slate-100 text-slate-500">
          {loading ? (
            <Loader2 className="w-4 h-4 text-[#0A4D92] animate-spin" />
          ) : result ? (
            expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />
          ) : (
            <Eye className="w-4 h-4 text-[#0A4D92]" />
          )}
        </div>
      </button>

      {/* Error State */}
      {error && (
        <div className="px-4 py-3 bg-red-50 border-t border-red-200 text-sm text-red-600 font-semibold flex gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> {error}
        </div>
      )}

      {/* Results Panel */}
      {result && expanded && (
        <div className="px-4 py-4 border-t border-slate-100 space-y-4 bg-white animate-in slide-in-from-top-2">
          {/* Summary */}
          <p className="text-sm text-slate-700 font-semibold leading-snug">
            {result.summary}
          </p>

          {/* Quality score */}
          <div>
            <p className="text-[0.65rem] font-black text-slate-400 uppercase tracking-widest mb-1.5">
              Quality Score
            </p>
            <ScoreBar score={result.qualityScore} />
          </div>

          {/* Status */}
          <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
            {result.isVenue ? (
              <div className="flex items-center gap-2 text-green-600 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" /> Recognised as a valid property
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-600 text-xs font-bold">
                <AlertTriangle className="w-4 h-4" /> May not be a valid property photo
              </div>
            )}
          </div>

          {/* Issues */}
          {result.issues.length > 0 && (
            <div>
              <p className="text-[0.65rem] font-black text-slate-400 uppercase tracking-widest mb-2">Critical Issues</p>
              <ul className="space-y-1.5 bg-red-50/50 p-3 rounded-xl border border-red-100">
                {result.issues.map((issue, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-red-700 font-semibold">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-px text-red-500" />
                    {issue}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Suggestions */}
          {result.suggestions.length > 0 && (
            <div>
              <p className="text-[0.65rem] font-black text-slate-400 uppercase tracking-widest mb-2">Pro Tips</p>
              <ul className="space-y-1.5 bg-blue-50/50 p-3 rounded-xl border border-[#0A4D92]/10">
                {result.suggestions.map((s, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-[#0A4D92] font-semibold">
                    <Sparkles className="w-3.5 h-3.5 flex-shrink-0 mt-px" />
                    {s}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
    }
                                                                                                                      

