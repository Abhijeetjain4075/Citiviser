/**
 * CITIVISER | ADMIN ERROR LOGS (POSTGRES)
 * ─────────────────────────────────────────────────────────────────────────────
 * - Secured Server Actions with verifySuperAdmin()
 * - Drizzle/Postgres instead of Firestore
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Bug, Trash2 } from "lucide-react";

import { authorizeAdmin } from "@/lib/adminAuthorization";
import { auditMandatory } from "@/lib/audit";
import { formatDate } from "@/lib/utils";
import { getDb } from "@/db/client";
import { errorLogs } from "@/db/schema";
import { desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Error Logs | Citiviser Admin",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } }
};

async function verifySuperAdmin(risk: "read" | "high" = "read") {
  let authorization: Awaited<ReturnType<typeof authorizeAdmin>> | null = null;
  try {
    authorization = await authorizeAdmin({ risk });
  } catch {
    redirect("/?auth=required");
  }
  if (!authorization) redirect("/?auth=required");
  return authorization.caller;
}

interface ErrorLog {
  id:        string;
  message:   string;
  stack?:    string | null;
  url?:      string | null;
  category:  string;
  createdAt: number;
}

async function handleDeleteLog(logId: string) {
  "use server";
  const admin = await verifySuperAdmin("high");
  const auditBase = {
    actor: { uid: admin.uid, email: admin.email ?? undefined },
    target: { type: "system" as const, id: logId },
  };
  // Destructive and irreversible: intent first, then the delete.
  await auditMandatory({ ...auditBase, action: "error_logs.delete.requested", metadata: { outcome: "requested" } });
  try {
    const db = getDb();
    await db.delete(errorLogs).where(eq(errorLogs.id, logId));
  } catch (error: unknown) {
    console.error("Failed to delete log:", error);
    throw new Error("Could not delete the log entry.");
  }
  try {
    await auditMandatory({ ...auditBase, action: "error_logs.delete", metadata: { outcome: "applied" } });
  } catch {
    console.error("Outcome audit failed after deleting a log entry.", { logId });
  }
  revalidatePath("/admin/error-logs");
}

async function handleClearAll() {
  "use server";
  const admin = await verifySuperAdmin("high");
  const auditBase = {
    actor: { uid: admin.uid, email: admin.email ?? undefined },
    target: { type: "system" as const, id: "error_logs" },
  };
  await auditMandatory({ ...auditBase, action: "error_logs.clear.requested", metadata: { outcome: "requested" } });
  let cleared = 0;
  try {
    const db = getDb();
    // Clear the 500 most-recent logs (anything older is already pruned by
    // the rate-limited /api/log-error endpoint)
    const recent = await db
      .select({ id: errorLogs.id })
      .from(errorLogs)
      .orderBy(desc(errorLogs.createdAt))
      .limit(500);
    for (const r of recent) {
      await db.delete(errorLogs).where(eq(errorLogs.id, r.id));
      cleared += 1;
    }
  } catch (error: unknown) {
    console.error("Failed to clear logs:", error);
    throw new Error("Could not clear the log entries.");
  }
  try {
    await auditMandatory({ ...auditBase, action: "error_logs.clear", metadata: { outcome: "applied", cleared } });
  } catch {
    console.error("Outcome audit failed after clearing log entries.", { cleared });
  }
  revalidatePath("/admin/error-logs");
}

function CategoryBadge({ cat }: { cat: string }) {
  const MAP: Record<string, { label: string; cls: string }> = {
    chunk:     { label: "Chunk",    cls: "bg-purple-100 text-purple-700" },
    network:   { label: "Network",  cls: "bg-amber-100 text-amber-700"  },
    auth:      { label: "Auth",     cls: "bg-red-100 text-red-700"      },
    // Legacy bucket: historic rows were written before the Postgres migration.
    firestore: { label: "Database", cls: "bg-blue-100 text-blue-700"    },
    database:  { label: "Database", cls: "bg-blue-100 text-blue-700"    },
    render:    { label: "Render",   cls: "bg-orange-100 text-orange-700"},
    unknown:   { label: "Unknown",  cls: "bg-slate-100 text-slate-600"  },
  };
  const safeCat = typeof cat === "string" ? cat.toLowerCase() : "unknown";
  const { label, cls } = MAP[safeCat] ?? MAP.unknown;
  return (
    <span className={`inline-block text-micro font-black px-2 py-0.5 rounded-full uppercase tracking-wider ${cls}`}>
      {label}
    </span>
  );
}

export default async function ErrorLogsPage() {
  await verifySuperAdmin();

  const db = getDb();
  const rows = await db
    .select()
    .from(errorLogs)
    .orderBy(desc(errorLogs.createdAt))
    .limit(200)
    .catch((): (typeof errorLogs.$inferSelect)[] => []);

  const logs: ErrorLog[] = rows.map((r) => ({
    id:        r.id,
    message:   r.message ?? "Unknown Error",
    stack:     r.stack ?? null,
    url:       r.url ?? null,
    category:  r.category ?? "unknown",
    createdAt: r.createdAt instanceof Date ? r.createdAt.getTime() : new Date(r.createdAt ?? 0).getTime(),
  }));

  const counts: Record<string, number> = {};
  for (const log of logs) {
    counts[log.category] = (counts[log.category] ?? 0) + 1;
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-gradient-to-r from-navy to-blue py-8 px-6">
        <div className="max-w-5xl mx-auto">
          <Link href="/admin" className="flex items-center gap-1.5 text-white/70 hover:text-white text-sm font-semibold mb-4 transition-colors w-fit">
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
                <button type="submit" aria-label="Clear all logs" className="flex items-center gap-2 px-4 py-2.5 bg-red-500/20 hover:bg-red-500/40 text-white font-bold text-sm rounded-xl border border-red-400/30 transition-all">
                  <Trash2 className="w-4 h-4" /> Clear All Logs
                </button>
              </form>
            )}
          </div>
          {Object.keys(counts).length > 0 && (
            <div className="flex flex-wrap gap-2 mt-5">
              {Object.entries(counts).map(([cat, n]) => (
                <span key={cat} className="flex items-center gap-1.5 bg-white/10 text-white text-xs font-bold px-3 py-1.5 rounded-full border border-white/20">
                  <span className="capitalize">{cat}</span>
                  <span className="bg-white/20 rounded-full px-1.5 py-px text-micro">{n}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto py-8 px-6">
        {logs.length === 0 ? (
          <div className="text-center py-20 text-slate-500">
            <Bug className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="font-black text-lg">No errors logged.</p>
            <p className="text-sm">Your app is healthy. 🎉</p>
          </div>
        ) : (
          <div className="space-y-3">
            {logs.map((log) => (
              <div key={log.id} className="bg-white rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <CategoryBadge cat={log.category} />
                    <span className="text-xs text-slate-500">{formatDate(new Date(log.createdAt))}</span>
                  </div>
                  <form action={handleDeleteLog.bind(null, log.id)}>
                    <button type="submit" className="text-xs text-rose-600 hover:text-rose-800">
                      <Trash2 className="w-3.5 h-3.5 inline" /> Delete
                    </button>
                  </form>
                </div>
                <p className="text-sm font-mono text-slate-800 break-all">{log.message}</p>
                {log.url && <p className="text-xs text-slate-500 mt-1">{log.url}</p>}
                {log.stack && (
                  <details className="mt-2">
                    <summary className="text-xs text-slate-500 cursor-pointer">Stack trace</summary>
                    <pre className="text-micro text-slate-600 mt-1 overflow-x-auto bg-slate-50 p-2 rounded">{log.stack}</pre>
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
