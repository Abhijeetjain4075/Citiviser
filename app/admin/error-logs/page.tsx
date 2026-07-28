/**
 * CITIVISER | ADMIN ERROR LOGS (GOD-MODE)
 * ─────────────────────────────────────────────────────────────────────────────
 * Fixes Applied:
 * 1. Secured Server Actions with verifySuperAdmin()
 * 2. Next.js 15 Firestore Timestamp Serialization Fix
 * 3. Strict NOINDEX SEO Metadata
 * 4. Fixed redirect() swallowing inside try/catch blocks
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bug, Trash2 } from "lucide-react";

import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import type { ErrorCategory } from "@/lib/errorMonitor";

export const dynamic = "force-dynamic";

// ── STRICT ADMIN SEO (DO NOT INDEX) ──────────────────────────────────────────
export const metadata: Metadata = {
  title: "Error Logs | Citiviser Admin",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
};

// FIX: Removed the SUPER_ADMIN literal + email check. Same regression as
// /admin/page.tsx and /admin/add-venue/page.tsx. requireAdmin() now
// correctly handles both the custom-claim path and the bootstrap email path.
async function verifySuperAdmin() {
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    redirect("/?auth=required"); // Safe redirect (outside the catch block)
  }
  return admin;
}

// ── Data types ────────────────────────────────────────────────────────────────
interface ErrorLog {
  id:        string;
  message:   string;
  stack?:    string;
  url?:      string;
  uid?:      string;
  category:  ErrorCategory;
  createdAt: number; // Changed to number for safe Next.js serialization
}

// ── SAFE TIMESTAMP EXTRACTOR ──────────────────────────────────────────────────
function getSafeTimeMs(obj: any): number {
  if (!obj) return Date.now();
  if (typeof obj.toMillis === 'function') return obj.toMillis();
  if (obj instanceof Date) return obj.getTime();
  if (typeof obj === 'string' || typeof obj === 'number') return new Date(obj).getTime();
  return Date.now();
}

// ── Secured Server Actions ────────────────────────────────────────────────────
async function handleDeleteLog(logId: string) {
  "use server";
  await verifySuperAdmin(); // CRITICAL: Secures the API endpoint
  try {
    await adminDb.collection("errorLogs").doc(logId).delete();
  } catch (error: any) {
    console.error("Failed to delete log:", error);
  }
  revalidatePath("/admin/error-logs");
}

async function handleClearAll() {
  "use server";
  await verifySuperAdmin(); // CRITICAL: Secures the API endpoint
  try {
    const snap = await adminDb.collection("errorLogs").limit(500).get();
    if (!snap.empty) {
      const batch = adminDb.batch();
      snap.docs.forEach((d: any) => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (error: any) {
    console.error("Failed to clear logs:", error);
  }
  revalidatePath("/admin/error-logs");
}

// ── Category badge ────────────────────────────────────────────────────────────
function CategoryBadge({ cat }: { cat: ErrorCategory | string }) {
  const MAP: Record<string, { label: string; cls: string }> = {
    chunk:     { label: "Chunk",    cls: "bg-purple-100 text-purple-700" },
    network:   { label: "Network",  cls: "bg-amber-100 text-amber-700"  },
    auth:      { label: "Auth",     cls: "bg-red-100 text-red-700"      },
    firestore: { label: "Firestore",cls: "bg-blue-100 text-blue-700"    },
    render:    { label: "Render",   cls: "bg-orange-100 text-orange-700"},
    unknown:   { label: "Unknown",  cls: "bg-slate-100 text-slate-600"  },
  };
  
  const safeCat = typeof cat === 'string' ? cat.toLowerCase() : 'unknown';
  const { label, cls } = MAP[safeCat] ?? MAP.unknown;
  
  return (
    <span className={`inline-block text-[0.65rem] font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${cls}`}>
      {label}
    </span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default async function ErrorLogsPage() {
  await verifySuperAdmin();

  // Fetch up to 200 most recent error logs
  const snap = await adminDb
    .collection("errorLogs")
    .orderBy("createdAt", "desc")
    .limit(200)
    .get()
    .catch(() => null);

  // Safe Serialization of Firestore Data
  const logs: ErrorLog[] = snap
    ? snap.docs.map((d: any) => {
        const data = d.data();
        return {
          id: d.id,
          message: data.message || "Unknown Error",
          stack: data.stack || "",
          url: data.url || "",
          uid: data.uid || "",
          category: data.category || "unknown",
          createdAt: getSafeTimeMs(data.createdAt), 
        };
      })
    : [];

  // Summary counts
  const counts: Record<string, number> = {};
  for (const log of logs) {
    counts[log.category] = (counts[log.category] ?? 0) + 1;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-navy to-blue py-8 px-6">
        <div className="max-w-5xl mx-auto">
          <Link
            href="/admin"
            className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm font-semibold mb-4 transition-colors w-fit"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Admin
          </Link>
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center">
                <Bug className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="font-display font-black text-2xl text-white">Error Logs</h1>
                <p className="text-slate-300 text-sm">{logs.length} recent errors from clients</p>
              </div>
            </div>

            {logs.length > 0 && (
              <form action={handleClearAll}>
                <button
                  type="submit"
                  aria-label="Clear all logs"
                  className="flex items-center gap-2 px-4 py-2.5 bg-red-500/20 hover:bg-red-500/40 text-white font-bold text-sm rounded-xl border border-red-400/30 transition-all"
                >
                  <Trash2 className="w-4 h-4" /> Clear All Logs
                </button>
              </form>
            )}
          </div>

          {/* Category summary pills */}
          {Object.keys(counts).length > 0 && (
            <div className="flex flex-wrap gap-2 mt-5">
              {Object.entries(counts).map(([cat, n]) => (
                <span
                  key={cat}
                  className="flex items-center gap-1.5 bg-white/10 text-white text-xs font-bold px-3 py-1.5 rounded-full border border-white/20"
                >
                  <span className="capitalize">{cat}</span>
                  <span className="bg-white/20 rounded-full px-1.5 py-px text-[0.6rem]">{n}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="max-w-5xl mx-auto px-4 py-8">
        {logs.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center">
            <div className="text-5xl mb-4">✅</div>
            <h2 className="font-bold text-xl text-slate-700 mb-2">No errors logged</h2>
            <p className="text-slate-500 text-sm">
              Your users haven&apos;t encountered any client-side errors recently.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {logs.map((log) => (
              <div
                key={log.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 group"
              >
                {/* Top row */}
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <CategoryBadge cat={log.category} />
                    <p className="font-bold text-sm text-slate-900 leading-snug">
                      {log.message.slice(0, 120)}
                      {log.message.length > 120 && "…"}
                    </p>
                  </div>

                  <form action={handleDeleteLog.bind(null, log.id)}>
                    <button
                      type="submit"
                      aria-label="Delete log"
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>

                {/* Meta row */}
                <div className="flex flex-wrap gap-x-5 gap-y-1 mt-2 text-[0.7rem] text-slate-400 font-medium">
                  {log.url && (
                    <span className="truncate max-w-xs" title={log.url}>
                      🔗 {log.url.replace(/^https?:\/\/[^/]+/, "")}
                    </span>
                  )}
                  {log.uid && (
                    <span>👤 {log.uid.slice(0, 14)}…</span>
                  )}
                  <span>🕐 {formatDate(new Date(log.createdAt).toISOString())}</span>
                </div>

                {/* Stack trace (collapsed) */}
                {log.stack && (
                  <details className="mt-3">
                    <summary className="text-[0.7rem] font-bold text-slate-400 cursor-pointer hover:text-slate-600 select-none">
                      Stack trace
                    </summary>
                    <pre className="mt-2 text-[0.65rem] text-slate-500 bg-slate-50 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap break-all leading-relaxed font-mono">
                      {log.stack.slice(0, 800)}
                    </pre>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
                    }
                    
