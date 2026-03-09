"use client";
import SchemaBuilder from '@/components/SchemaBuilder';
import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db }                      from "@/lib/firebase";
import { useAuth }                 from "@/components/AuthProvider";
import { createVenue }             from "@/app/actions/venue";
import type { Venue }              from "@/types";
import { formatINR }               from "@/lib/utils";
import LoginModal                  from "@/components/LoginModal";
import { VENUE_CATEGORIES, INDIAN_CITIES } from "@/lib/utils";
import Image from "next/image";
import { CheckCircle, Building2, Plus } from "lucide-react";

const AMENITIES_LIST = ["Parking","AC","Catering","DJ Setup","Pool","WiFi","Power Backup","Security","Decor","Projector","Lawn","Stage","Valet","Bar","CCTV","Changing Room","Bridal Suite"];

export default function HostPage() {
  const { user, loading: authLoading } = useAuth();
  const [venues,    setVenues]    = useState<Venue[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [formOpen,  setFormOpen]  = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result,    setResult]    = useState<{ venueId: string } | null>(null);
  const [error,     setError]     = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [form, setForm] = useState({
    propertyName: "", description: "", category: "Banquet Hall", listingType: "Venue",
    location: "", city: "", state: "", pincode: "", price: "", capacity: "",
    amenities: [] as string[], ownerPhone: "",
  });

  const loadVenues = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const snap = await getDocs(query(collection(db, "venues"), where("ownerUid", "==", user.uid)));
      setVenues(snap.docs.map(d => ({ id: d.id, ...d.data() } as Venue)));
    } catch { /* silent — Firestore may be empty */ }
    finally { setLoading(false); }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setShowLogin(true); setLoading(false); return; }
    loadVenues();
  }, [user, authLoading, loadVenues]);

  const toggleAmenity = (a: string) => {
    setForm(f => ({
      ...f,
      amenities: f.amenities.includes(a) ? f.amenities.filter(x => x !== a) : [...f.amenities, a],
    }));
  };

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true); setError("");
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => {
      if (k === "amenities") (v as string[]).forEach(a => fd.append("amenities", a));
      else fd.append(k, String(v));
    });
    fd.append("ownerUid",   user.uid);
    fd.append("ownerEmail", user.email ?? "");
    fd.append("ownerName",  user.displayName ?? "Host");
    const res = await createVenue(fd);
    if (res.success && res.data) { setResult(res.data); setFormOpen(false); loadVenues(); }
    else setError(res.error ?? "Submission failed.");
    setSubmitting(false);
  };

  const STATUS_STYLES: Record<string, string> = {
    active:   "bg-green-50 text-green-700 border border-green-200",
    pending:  "bg-amber-50 text-amber-700 border border-amber-200",
    rejected: "bg-red-50 text-red-600 border border-red-200",
    inactive: "bg-slate-100 text-slate-600 border border-slate-200",
  };

  if (!user && !authLoading) return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Building2 className="w-16 h-16 text-slate-300 mx-auto mb-4" />
          <h2 className="font-bold text-xl mb-2">Sign in to access Host Portal</h2>
          <button onClick={() => setShowLogin(true)} className="mt-4 px-6 py-3 bg-blue text-white font-bold rounded-xl">Sign In with Google</button>
        </div>
      </div>
    </>
  );

  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen">
        {/* Header */}
        <div className="bg-gradient-to-r from-navy to-blue py-10">
          <div className="container flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display font-black text-3xl text-white">Host Portal</h1>
              <p className="text-slate-300 text-sm mt-1">Manage your listings and track bookings</p>
            </div>
            <button onClick={() => setFormOpen(true)}
              className="flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all">
              <Plus className="w-4 h-4" /> List New Property
            </button>
          </div>
        </div>

        <div className="container py-8">
          {result && (
            <div className="mb-6 p-4 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3">
              <CheckCircle className="w-5 h-5 text-green-500 flex-shrink-0" />
              <div>
                <p className="font-bold text-green-700 text-sm">Property submitted for AI review!</p>
                <p className="text-xs text-green-600">It will go live within 24 hours after verification.</p>
              </div>
            </div>
          )}

          {/* My listings */}
          <h2 className="font-bold text-lg text-slate-900 mb-4">My Listings ({venues.length})</h2>
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[...Array(3)].map((_,i)=>(
                <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                  <div className="skeleton h-40" />
                  <div className="p-4 space-y-2"><div className="skeleton h-4 w-3/4" /><div className="skeleton h-3 w-1/2" /></div>
                </div>
              ))}
            </div>
          ) : venues.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300">
              <Building2 className="w-12 h-12 text-slate-300 mx-auto mb-4" />
              <h3 className="font-bold text-slate-600 mb-2">No listings yet</h3>
              <p className="text-slate-400 text-sm mb-6">List your first property for free.</p>
              <button onClick={() => setFormOpen(true)} className="px-6 py-3 bg-blue text-white font-bold rounded-xl hover:-translate-y-0.5 transition-all">
                + Add Property
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {venues.map(v => (
                <div key={v.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden hover:shadow-card-hover transition-all">
                  {v.coverImage ? (
                    <div className="relative w-full h-40">
                      <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover" sizes="(max-width:640px) 100vw, 33vw" />
                    </div>
                  ) : (
                    <div className="w-full h-40 bg-slate-100 flex items-center justify-center text-slate-400 text-sm">No photo</div>
                  )}
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className="font-bold text-slate-900 text-sm">{v.propertyName}</h3>
                      <span className={`text-[0.65rem] font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${STATUS_STYLES[v.status] ?? ""}`}>
                        {v.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mb-3">📍 {v.city} · {v.category}</p>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-black text-blue">{formatINR(v.price)}/{v.priceUnit}</span>
                      <span className="text-slate-500 text-xs">{v.bookingCount} bookings</span>
                    </div>
                    {v.aiVerified && (
                      <div className="mt-2 flex items-center gap-1 text-xs font-bold text-green-600">
                        <CheckCircle className="w-3 h-3" /> AI Verified
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Listing form modal */}
          {formOpen && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center overflow-y-auto py-8 px-4">
              <div className="bg-white rounded-3xl w-full max-w-2xl shadow-[0_32px_80px_rgba(0,0,0,.3)] animate-fade-up">
                <div className="p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white rounded-t-3xl">
                  <h2 className="font-display font-bold text-xl">List New Property</h2>
                  <button onClick={() => setFormOpen(false)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-600 hover:bg-slate-200">✕</button>
                </div>

                <div className="p-6 space-y-5">
                  {/* Basic Info */}
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Property Name *</label>
                    <input value={form.propertyName} onChange={e => setForm(f=>({...f,propertyName:e.target.value}))}
                      placeholder="e.g. Green Valley Farmhouse"
                      className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Category *</label>
                      <select value={form.category} onChange={e => setForm(f=>({...f,category:e.target.value}))}
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                        {VENUE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Listing Type</label>
                      <select value={form.listingType} onChange={e => setForm(f=>({...f,listingType:e.target.value}))}
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                        <option>Venue</option><option>Stay</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Description *</label>
                    <textarea value={form.description} rows={3} onChange={e => setForm(f=>({...f,description:e.target.value}))}
                      placeholder="Describe your venue, features, and what makes it special…"
                      className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue resize-none" />
                  </div>

                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Full Address *</label>
                    <input value={form.location} onChange={e => setForm(f=>({...f,location:e.target.value}))}
                      placeholder="e.g. 123 Farm Road, Sikar Road, Jaipur"
                      className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">City *</label>
                      <select value={form.city} onChange={e => setForm(f=>({...f,city:e.target.value}))}
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                        <option value="">Select</option>
                        {INDIAN_CITIES.map(c => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">State *</label>
                      <input value={form.state} onChange={e => setForm(f=>({...f,state:e.target.value}))}
                        placeholder="e.g. Rajasthan"
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Pincode *</label>
                      <input value={form.pincode} maxLength={6} onChange={e => setForm(f=>({...f,pincode:e.target.value.replace(/\D/g,"")}))}
                        placeholder="302001"
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Price (₹) *</label>
                      <input type="number" value={form.price} onChange={e => setForm(f=>({...f,price:e.target.value}))}
                        placeholder="25000"
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Max Guests *</label>
                      <input type="number" value={form.capacity} onChange={e => setForm(f=>({...f,capacity:e.target.value}))}
                        placeholder="200"
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                    </div>
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Phone *</label>
                      <input type="tel" value={form.ownerPhone} onChange={e => setForm(f=>({...f,ownerPhone:e.target.value}))}
                        placeholder="9876543210"
                        className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
                    </div>
                  </div>

                  {/* Amenities */}
                  <div>
                    <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Amenities</label>
                    <div className="flex flex-wrap gap-2">
                      {AMENITIES_LIST.map(a => (
                        <button key={a} type="button" onClick={() => toggleAmenity(a)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition-all ${
                            form.amenities.includes(a)
                              ? "bg-blue border-blue text-white"
                              : "bg-white border-slate-200 text-slate-600 hover:border-blue hover:text-blue"
                          }`}>
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">⚠️ {error}</div>}

                  <div className="flex gap-3 pt-2">
                    <button onClick={() => setFormOpen(false)} className="px-5 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600">Cancel</button>
                    <button onClick={handleSubmit} disabled={submitting}
                      className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50">
                      {submitting ? "🤖 AI reviewing…" : "Submit for AI Review →"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
