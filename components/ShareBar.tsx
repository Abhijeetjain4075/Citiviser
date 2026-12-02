"use client";
// components/ShareBar.tsx — Social share bar
// WhatsApp (critical for India), Twitter/X, Copy link
// Pure client island — no server data needed

import { useState, useCallback } from "react";
import { Copy, Check, Share2 } from "lucide-react";

interface Props {
  url:   string;
  title: string;
}

export default function ShareBar({ url, title }: Props) {
  const [copied, setCopied] = useState(false);

  const copyLink = useCallback(() => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }).catch(() => { /* clipboard not available */ });
  }, [url]);

  const encodedUrl   = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);

  return (
    <div className="flex flex-wrap items-center gap-2 py-5 border-y border-slate-200 mb-8">
      <span className="flex items-center gap-1.5 text-xs font-black text-slate-500 uppercase tracking-widest mr-1">
        <Share2 className="w-3.5 h-3.5" /> Share
      </span>

      {/* WhatsApp — most important for India */}
      <a
        href={`https://wa.me/?text=${encodedTitle}%20${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on WhatsApp"
        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#25D366] text-white text-xs font-bold rounded-full hover:bg-[#1ebe5d] hover:-translate-y-0.5 transition-all"
      >
        {/* WhatsApp SVG icon */}
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
          <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.122 1.533 5.854L0 24l6.318-1.508A11.954 11.954 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.818 9.818 0 01-5.007-1.373l-.36-.214-3.727.889.923-3.618-.235-.372A9.818 9.818 0 1112 21.818z"/>
        </svg>
        WhatsApp
      </a>

      {/* Twitter / X */}
      <a
        href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}&via=citiviser`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on Twitter"
        className="flex items-center gap-1.5 px-3 py-1.5 bg-black text-white text-xs font-bold rounded-full hover:bg-slate-800 hover:-translate-y-0.5 transition-all"
      >
        {/* X / Twitter SVG */}
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
        </svg>
        Post
      </a>

      {/* Copy link */}
      <button
        onClick={copyLink}
        aria-label="Copy link"
        className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-full border transition-all hover:-translate-y-0.5 ${
          copied
            ? "bg-green-50 text-green-700 border-green-200"
            : "bg-slate-50 text-slate-600 border-slate-200 hover:border-blue/30 hover:text-blue"
        }`}
      >
        {copied
          ? <><Check className="w-3.5 h-3.5" /> Copied!</>
          : <><Copy className="w-3.5 h-3.5" /> Copy Link</>
        }
      </button>
    </div>
  );
}
