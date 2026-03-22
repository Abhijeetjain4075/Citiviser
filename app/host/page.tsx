"use client";

/**
 * CITIVISER | B2B HOST ACQUISITION PORTAL (V3.1 - MODULAR)
 * ─────────────────────────────────────────────────────────────────────────────
 * SEQUENCE: CRO -> EEAT -> VEO -> TECHNICAL SEO
 * FIX: Removed aggressive auto-login modal so B2B pitch is actually readable.
 * ─────────────────────────────────────────────────────────────────────────────
 */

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
import { CheckCircle, Building2, Plus, Zap, ShieldCheck, Wallet } from "lucide-react";

// 🌟 THE RANK ENGINE IMPORTS
import { generateVoiceProps, generateGodLevelSchema } from "@/lib/rankEngine";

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

  // LOGIC FIX: Do not auto-trigger the login modal. Let them read the pitch first!
  useEffect(() => {
    if (authLoading) return;
    if (!user) { 
      setLoading(false); 
      return; 
    }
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
    // =========================================================================
  // GUEST STATE: B2B ACQUISITION LANDING PAGE
  // =========================================================================
  if (!user && !authLoading) return (
    <>
      {/* 1. EEAT & TECHNICAL SEO: Safely injects the God Level Schema via your component */}
      <SchemaBuilder schema={generateGodLevelSchema("organization" as any)} />

      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-[80vh] flex flex-col items-center justify-center bg-slate-50/50 px-4 pt-12">
        <div className="text-center max-w-2xl mx-auto">
          {/* CRO: High-contrast value proposition */}
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-blue/10 text-blue font-black text-xs uppercase tracking-widest mb-6">
            <Zap className="w-4 h-4" /> B2B SaaS Platform
          </div>
          <h1 className="font-display font-black text-4xl md:text-5xl text-slate-900 mb-6 tracking-tight">
            Grow Your Venue Business with <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue to-blue-light">Zero Commission</span>
          </h1>
          <p className="text-lg text-slate-500 mb-10 max-w-xl mx-auto">
            Citiviser isn't just a marketplace. We provide a powerful CRM, direct UPI payouts, and AI-driven lead generation. Join the revolution.
          </p>

          {/* Value Props Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <Wallet className="w-8 h-8 text-green-500 mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">Direct UPI Payments</h3>
              <p className="text-xs text-slate-500">100% of the advance goes directly to your bank account instantly.</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <Zap className="w-8 h-8 text-amber-500 mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">Free CRM & Tools</h3>
              <p className="text-xs text-slate-500">Manage bookings, generate quotes, and track analytics in one dashboard.</p>
            </div>
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
              <ShieldCheck className="w-8 h-8 text-blue mb-4 mx-auto" />
              <h3 className="font-bold text-slate-900 mb-2">AI Verification</h3>
              <p className="text-xs text-slate-500">Stand out with a verified badge to build immediate trust with clients.</p>
            </div>
          </div>

          <button 
            onClick={() => setShowLogin(true)} 
            className="px-8 py-4 bg-gradient-to-r from-blue to-blue-light text-white font-black text-lg rounded-2xl shadow-blue hover:-translate-y-1 transition-all"
            {...generateVoiceProps("Sign In", "Access Host Portal")}
          >
            Access Host Portal
          </button>
        </div>
      </div>
    </>
  );
    // =========================================================================
  // AUTHENTICATED STATE: HOST DASHBOARD & FORM
  // =========================================================================
  return (
    <>
      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
      <div className="min-h-screen bg-slate-50/30">
        
        {/* Header */}
        <div className="bg-gradient-to-r from-[#0b1120] to-[#1e293b] py-12 border-b border-white/10 relative overflow-hidden">
          <div className="absolute inset-0 bg-[url('/noise.png')] opacity-5 mix-blend-overlay"></div>
          <div className="container flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative z-10">
            <div>
              <h1 className="font-display font-black text-3xl text-white tracking-tight">Host Dashboard</h1>
              <p className="text-slate-400 text-sm mt-2 font-medium">Manage your portfolio, track bookings, and generate quotes.</p>
            </div>
            <button 
              onClick={() => setFormOpen(true)}
              className="flex items-center gap-2 px-6 py-3 bg-[#F26B21] hover:bg-[#d95a18] text-white font-bold rounded-xl shadow-[0_8px_16px_-6px_rgba(242,107,33,0.4)] hover:-translate-y-0.5 transition-all"
              {...generateVoiceProps("List Property", "Open new venue listing form")}
            >
              <Plus className="w-4 h-4" /> List New Property
            </button>
          </div>
        </div>

        <div className="container py-10">
          {result && (
            <div className="mb-8 p-5 bg-green-50/50 border border-green-200/60 rounded-2xl flex items-start gap-4 animate-fade-in">
              <CheckCircle className="w-6 h-6 text-green-500 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-green-800 text-sm mb-1">Property submitted to AI Engine!</p>
                <p className="text-sm text-green-600/80">Our systems are analyzing your listing. It will go live within 24 hours.</p>
              </div>
            </div>
          )}

          {/* My listings */}
          <div className="flex items-center justify-between mb-6">
            <h2 className="font-black text-xl text-slate-900 tracking-tight">My Portfolio</h2>
            <span className="text-sm font-bold text-slate-400 bg-white px-3 py-1 rounded-lg border border-slate-200 shadow-sm">{venues.length} Active</span>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(3)].map((_,i)=>(
                <div key={i} className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm">
                  <div className="skeleton h-48 w-full bg-slate-100 animate-pulse" />
                  <div className="p-5 space-y-3">
                    <div className="skeleton h-5 w-3/4 bg-slate-100 animate-pulse rounded" />
                    <div className="skeleton h-4 w-1/2 bg-slate-100 animate-pulse rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : venues.length === 0 ? (
            <div className="w-full py-24 bg-white rounded-[2.5rem] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center text-center px-10">
              <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-6">
                <Building2 className="w-10 h-10 text-slate-300" />
              </div>
              <h3 className="text-xl font-black text-slate-900 mb-2">Your Portfolio is Empty</h3>
              <p className="text-sm text-slate-500 max-w-sm mb-8 leading-relaxed">List your first property today and start receiving zero-commission bookings directly via UPI.</p>
              <button 
                onClick={() => setFormOpen(true)} 
                className="px-8 py-4 bg-[#0A4D92] text-white font-black rounded-xl hover:bg-[#083d75] shadow-lg hover:-translate-y-1 transition-all"
                {...generateVoiceProps("Create Listing", "Create your first property listing")}
              >
                + Create Your First Listing
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {venues.map(v => (
                <div key={v.id} className="group bg-white rounded-3xl border border-slate-100 overflow-hidden hover:shadow-2xl hover:border-blue/20 transition-all duration-300">
                  {v.coverImage ? (
                    <div className="relative w-full h-48 overflow-hidden">
                      <Image src={v.coverImage} alt={v.propertyName} fill className="object-cover group-hover:scale-105 transition-transform duration-700" sizes="(max-width:768px) 100vw, 33vw" />
                      <div className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm px-3 py-1 rounded-full shadow-sm flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${v.status === 'active' ? 'bg-green-500' : 'bg-amber-500'}`}></span>
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-700">{v.status}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="w-full h-48 bg-slate-50 flex items-center justify-center border-b border-slate-100">
                      <Building2 className="w-8 h-8 text-slate-300" />
                    </div>
                  )}
                  <div className="p-6">
                    <h3 className="font-black text-lg text-slate-900 mb-1 line-clamp-1 group-hover:text-blue transition-colors">{v.propertyName}</h3>
                    <p className="text-xs font-semibold text-slate-500 mb-4 uppercase tracking-wider">📍 {v.city} · {v.category}</p>
                    
                    <div className="flex items-end justify-between pt-4 border-t border-slate-100">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Base Price</p>
                        <p className="font-black text-xl text-slate-900">{formatINR(v.price)}<span className="text-sm text-slate-400 font-semibold">/{v.priceUnit}</span></p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Metrics</p>
                        <p className="text-sm font-bold text-blue bg-blue/5 px-2 py-1 rounded-lg">{v.bookingCount} Bookings</p>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* LISTING FORM MODAL */}
          {formOpen && (
            <div className="fixed inset-0 z-50 bg-[#0b1120]/80 backdrop-blur-md flex items-start justify-center overflow-y-auto py-10 px-4">
              <div className="bg-white rounded-[2.5rem] w-full max-w-3xl shadow-2xl animate-fade-up overflow-hidden">
                <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                  <div>
                    <h2 className="font-display font-black text-2xl text-slate-900 tracking-tight">Property Matrix</h2>
                    <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">AI Injection Form</p>
                  </div>
                  <button onClick={() => setFormOpen(false)} className="w-10 h-10 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-slate-400 hover:text-slate-900 hover:border-slate-300 hover:shadow-sm transition-all">✕</button>
                </div>

                <div className="p-8 space-y-8">
                  {/* Basic Info Section */}
                  <div className="space-y-6">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">1. Core Details</h3>
                    
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Property Name <span className="text-red-500">*</span></label>
                      <input value={form.propertyName} onChange={e => setForm(f=>({...f,propertyName:e.target.value}))}
                        placeholder="e.g. Royal Heritage Banquet"
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Category <span className="text-red-500">*</span></label>
                        <select value={form.category} onChange={e => setForm(f=>({...f,category:e.target.value}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors appearance-none">
                          {VENUE_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Listing Type</label>
                        <select value={form.listingType} onChange={e => setForm(f=>({...f,listingType:e.target.value}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors appearance-none">
                          <option>Venue</option><option>Stay</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Description <span className="text-red-500">*</span></label>
                      <textarea value={form.description} rows={4} onChange={e => setForm(f=>({...f,description:e.target.value}))}
                        placeholder="Detail the architecture, vibe, and unique selling points of your space to help the AI match you with the right clients..."
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors resize-none leading-relaxed" />
                    </div>
                  </div>

                  {/* Location Section */}
                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">2. Geolocation</h3>
                    
                    <div>
                      <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Street Address <span className="text-red-500">*</span></label>
                      <input value={form.location} onChange={e => setForm(f=>({...f,location:e.target.value}))}
                        placeholder="e.g. Plot 42, Industrial Area Phase 1"
                        className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">City <span className="text-red-500">*</span></label>
                        <select value={form.city} onChange={e => setForm(f=>({...f,city:e.target.value}))}
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors appearance-none">
                          <option value="">Select City</option>
                          {INDIAN_CITIES.map(c => <option key={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">State <span className="text-red-500">*</span></label>
                        <input value={form.state} onChange={e => setForm(f=>({...f,state:e.target.value}))}
                          placeholder="e.g. Punjab"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                      </div>
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Pincode <span className="text-red-500">*</span></label>
                        <input value={form.pincode} maxLength={6} onChange={e => setForm(f=>({...f,pincode:e.target.value.replace(/\D/g,"")}))}
                          placeholder="141001"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors font-mono" />
                      </div>
                    </div>
                  </div>

                  {/* Metrics Section */}
                  <div className="space-y-6 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">3. Logistics & Pricing</h3>
                    
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Base Price (₹) <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <span className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 font-bold">₹</span>
                          <input type="number" value={form.price} onChange={e => setForm(f=>({...f,price:e.target.value}))}
                            placeholder="50000"
                            className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl pl-9 pr-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Max Capacity <span className="text-red-500">*</span></label>
                        <div className="relative">
                          <input type="number" value={form.capacity} onChange={e => setForm(f=>({...f,capacity:e.target.value}))}
                            placeholder="500"
                            className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">Direct Phone <span className="text-red-500">*</span></label>
                        <input type="tel" value={form.ownerPhone} onChange={e => setForm(f=>({...f,ownerPhone:e.target.value}))}
                          placeholder="9876543210"
                          className="w-full bg-slate-50 border-2 border-slate-200 rounded-xl px-5 py-4 text-sm font-semibold outline-none focus:bg-white focus:border-blue transition-colors" />
                      </div>
                    </div>
                  </div>

                  {/* Amenities */}
                  <div className="space-y-4 pt-6 border-t border-slate-100">
                    <h3 className="font-bold text-sm text-slate-900 border-b border-slate-100 pb-2">4. Features Matrix</h3>
                    <div className="flex flex-wrap gap-2.5">
                      {AMENITIES_LIST.map(a => (
                        <button key={a} type="button" onClick={() => toggleAmenity(a)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold border-2 transition-all ${
                            form.amenities.includes(a)
                              ? "bg-slate-900 border-slate-900 text-white shadow-md"
                              : "bg-white border-slate-200 text-slate-500 hover:border-slate-300 hover:text-slate-800"
                          }`}>
                          {a}
                        </button>
                      ))}
                    </div>
                  </div>

                  {error && <div className="p-4 bg-red-50 border-l-4 border-red-500 text-sm font-semibold text-red-700">Error: {error}</div>}

                  <div className="flex flex-col-reverse sm:flex-row gap-4 pt-8 mt-8 border-t border-slate-100">
                    <button onClick={() => setFormOpen(false)} className="px-8 py-4 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-600 transition-colors">Cancel</button>
                    <button onClick={handleSubmit} disabled={submitting}
                      className="flex-1 py-4 bg-[#0A4D92] hover:bg-[#083d75] text-white font-black text-lg rounded-xl shadow-lg hover:-translate-y-1 transition-all disabled:opacity-50 disabled:hover:translate-y-0 flex items-center justify-center gap-2"
                      {...generateVoiceProps("Submit", "Submit property to network")}
                    >
                      {submitting ? (
                        <><span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span> Processing Matrix...</>
                      ) : "Submit to Network →"}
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
