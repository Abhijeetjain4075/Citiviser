import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin } from "@/lib/auth";
import { approveVenue, rejectVenue } from "@/app/actions/venue";
import { confirmBooking } from "@/app/actions/booking";
import { deleteBlog } from "@/app/actions/blog";
import { formatINR, formatDate } from "@/lib/utils";
import type { Venue, Booking, Blog } from "@/types";

export const dynamic = "force-dynamic";

// ── BULLETPROOF TIMESTAMP EXTRACTOR ──────────────────────────────────────────
function getSafeTimeMs(obj: any): number {
  const d = obj.createdAt || obj.publishedAt || obj.updatedAt;
  if (!d) return 0;
  if (typeof d.toMillis === 'function') return d.toMillis();
  if (d instanceof Date) return d.getTime();
  if (typeof d === 'string' || typeof d === 'number') return new Date(d).getTime();
  return 0;
}

function displayDate(val: any): string {
  const ms = getSafeTimeMs({ createdAt: val });
  if (ms === 0) return "—";
  return formatDate(new Date(ms).toISOString());
}

async function getData() {
  // Fetching WITHOUT orderBy so Firebase doesn't hide documents with missing fields
  const [venuesSnap, bookingsSnap, blogsSnap] = await Promise.all([
    adminDb.collection("venues").limit(100).get(),
    adminDb.collection("bookings").limit(100).get(),
    adminDb.collection("blogs").limit(100).get(),
  ]);

  // Sort in memory to bypass strict Firebase index requirements
  const venues = venuesSnap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)).sort((a, b) => getSafeTimeMs(b) - getSafeTimeMs(a));
  const bookings = bookingsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Booking)).sort((a, b) => getSafeTimeMs(b) - getSafeTimeMs(a));
  const blogs = blogsSnap.docs.map(d => ({ id: d.id, ...d.data() } as Blog)).sort((a, b) => getSafeTimeMs(b) - getSafeTimeMs(a));
  
  return { venues, bookings, blogs };
}

// Named server actions
async function handleApproveVenue(venueId: string) {
  "use server";
  await approveVenue(venueId, process.env.ADMIN_EMAIL!);
  revalidatePath("/admin");
}

async function handleRejectVenue(venueId: string) {
  "use server";
  await rejectVenue(venueId, process.env.ADMIN_EMAIL!);
  revalidatePath("/admin");
}

async function handleConfirmBooking(bookingId: string) {
  "use server";
  await confirmBooking(bookingId, process.env.ADMIN_EMAIL!);
  revalidatePath("/admin");
}

async function handleDeleteBlog(blogId: string) {
  "use server";
  await deleteBlog(blogId, process.env.ADMIN_EMAIL!);
  revalidatePath("/admin");
}

export default async function AdminPage() {
  let admin;
  try { admin = await requireAdmin(); }
  catch { redirect("/?auth=required"); }

  const { venues, bookings, blogs } = await getData();

  const totalRevenue = bookings.filter(b => ["confirmed", "completed"].includes(b.status)).reduce((s, b) => s + (b.platformFee ?? 0), 0);
  const pendingVenues = venues.filter(v => v.status === "pending");
  const pendingBookings = bookings.filter(b => b.status === "utr_submitted");
  const activeVenues = venues.filter(v => v.status === "active").length;
  const publishedBlogs = blogs.filter(b => b.status === "published").length;
  const cities = new Set(venues.map(v => v.city)).size;

  const STATUS: Record<string, string> = {
    active: "✅", pending: "⏳", rejected: "❌", inactive: "○",
    confirmed: "✅", utr_submitted: "🔄", slot_locked: "⏳",
    completed: "🎉", cancelled: "❌", published: "✅",
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Header */}
      <div className="bg-gradient-to-r from-navy to-blue py-8 sticky top-16 z-40 shadow-sm">
        <div className="container flex items-center justify-between">
          <div>
            <h1 className="font-display font-black text-2xl text-white">⚙️ God-Mode Dashboard</h1>
            <p className="text-slate-300 text-xs mt-0.5">Total Platform Control · {admin.email}</p>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-bold text-white bg-white/10 px-3 py-1.5 rounded-full border border-white/20 shadow-sm">
            <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" /> Platform Live
          </span>
        </div>
      </div>

      <div className="container py-8">
        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-10">
          {[
            { label: "Total Bookings", value: bookings.length, color: "text-blue" },
            { label: "Revenue (10%)", value: formatINR(totalRevenue), color: "text-green-600", small: true },
            { label: "Active Venues", value: activeVenues, color: "text-navy" },
            { label: "Cities Covered", value: cities, color: "text-ember" },
            { label: "Blog Posts", value: publishedBlogs, color: "text-purple-600" },
            { label: "Action Required", value: pendingVenues.length + pendingBookings.length, color: "text-red-500" },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-2xl border border-slate-200 p-4 text-center shadow-sm">
              <div className={`font-display font-black text-2xl ${s.color} ${s.small ? "text-lg md:text-xl" : ""}`}>{s.value}</div>
              <div className="text-xs font-bold text-slate-500 mt-0.5 uppercase tracking-wider">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Pending Venues Action Center */}
        <section className="mb-10">
          <h2 className="font-bold text-lg text-slate-900 mb-4 flex items-center gap-2">
            🚨 Pending Venues
            {pendingVenues.length > 0 && <span className="bg-red-100 text-red-700 text-xs font-black px-2 py-0.5 rounded-full animate-pulse">{pendingVenues.length}</span>}
          </h2>
          {pendingVenues.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400 font-semibold shadow-sm">✅ All venues reviewed and cleared.</div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>{["Property","City","Category","Price","Owner","AI Rating","Actions"].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingVenues.map(v => (
                      <tr key={v.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-bold text-sm text-slate-900">{v.propertyName}</td>
                        <td className="px-4 py-3 text-sm text-slate-600 font-semibold">{v.city}</td>
                        <td className="px-4 py-3"><span className="bg-blue-soft text-blue text-xs font-bold px-2 py-0.5 rounded-full">{v.category}</span></td>
                        <td className="px-4 py-3 font-black text-green-700 text-sm">{formatINR(v.price)}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{v.ownerEmail}</td>
                        <td className="px-4 py-3 font-black text-blue">{v.aiScore ?? "—"}/100</td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <form action={handleApproveVenue.bind(null, v.id)}>
                              <button type="submit" className="px-3 py-1.5 bg-green-500 text-white text-xs font-bold rounded-lg hover:bg-green-600 transition-all shadow-sm">Approve</button>
                            </form>
                            <form action={handleRejectVenue.bind(null, v.id)}>
                              <button type="submit" className="px-3 py-1.5 bg-red-500 text-white text-xs font-bold rounded-lg hover:bg-red-600 transition-all shadow-sm">Reject</button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>

        {/* Master Venue List (New) */}
        <section className="mb-10">
          <h2 className="font-bold text-lg text-slate-900 mb-4">🏢 All Venues ({venues.length})</h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>{["Property","City","Price","Owner","Status","Created"].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {venues.map(v => (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-sm text-slate-900 max-w-[200px] truncate">{v.propertyName}</td>
                      <td className="px-4 py-3 text-sm text-slate-600">{v.city}</td>
                      <td className="px-4 py-3 font-bold text-sm">{formatINR(v.price)}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">{v.ownerEmail}</td>
                      <td className="px-4 py-3 text-xs font-bold">{STATUS[v.status] ?? ""} {v.status.toUpperCase()}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{displayDate(v.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Master Bookings Ledger */}
        <section className="mb-10">
          <h2 className="font-bold text-lg text-slate-900 mb-4 flex items-center gap-2">
            📅 All Bookings ({bookings.length})
            {pendingBookings.length > 0 && <span className="bg-blue-soft text-blue text-xs font-black px-2 py-0.5 rounded-full">{pendingBookings.length} pending UTR</span>}
          </h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>{["Guest","Venue","Event Date","Total","Advance","UTR","Status","Action"].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3"><div className="font-bold text-sm text-slate-900">{b.guestName}</div><div className="text-xs text-slate-400">{b.guestPhone}</div></td>
                      <td className="px-4 py-3 text-sm max-w-[140px] truncate font-semibold text-slate-700">{b.venueName}</td>
                      <td className="px-4 py-3 text-xs font-bold">{b.eventDate}</td>
                      <td className="px-4 py-3 font-black text-sm">{formatINR(b.totalAmount)}</td>
                      <td className="px-4 py-3 text-sm font-bold text-green-600">{formatINR(b.advanceAmount)}</td>
                      <td className="px-4 py-3 font-mono text-xs font-bold text-slate-500">{b.utr || "—"}</td>
                      <td className="px-4 py-3 text-xs font-bold">{STATUS[b.status] ?? ""} {b.status.toUpperCase()}</td>
                      <td className="px-4 py-3">
                        {b.status === "utr_submitted" ? (
                          <form action={handleConfirmBooking.bind(null, b.id)}>
                            <button type="submit" className="px-3 py-1.5 bg-green-500 text-white text-xs font-bold rounded-lg hover:bg-green-600 transition-all shadow-sm">Confirm</button>
                          </form>
                        ) : <span className="text-xs text-slate-300">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Master Content/Blog Hub */}
        <section>
          <h2 className="font-bold text-lg text-slate-900 mb-4">📝 Content Engine ({blogs.length} Posts)</h2>
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>{["Title","Author","Category","Status","Views","Date","Action"].map(h => <th key={h} className="text-left px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-widest">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {blogs.map(b => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-bold text-sm max-w-[250px] truncate text-slate-900">{b.title}</td>
                      <td className="px-4 py-3 text-sm font-semibold text-slate-600">{b.authorName}</td>
                      <td className="px-4 py-3"><span className="bg-blue-soft text-blue text-xs font-bold px-2 py-0.5 rounded-full">{b.category}</span></td>
                      <td className="px-4 py-3 text-xs font-bold">{STATUS[b.status] ?? ""} {b.status.toUpperCase()}</td>
                      <td className="px-4 py-3 text-sm font-black text-blue">{b.views || 0}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{displayDate(b.publishedAt || b.createdAt)}</td>
                      <td className="px-4 py-3">
                        <form action={handleDeleteBlog.bind(null, b.id)}>
                          <button type="submit" className="px-3 py-1.5 bg-red-50 text-red-600 border border-red-200 text-xs font-bold rounded-lg hover:bg-red-500 hover:text-white transition-all">Delete</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
