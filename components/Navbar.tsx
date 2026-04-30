"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { getInitials } from "@/lib/utils";
import { Menu, X, ChevronDown, RefreshCw, UserCircle } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import NotificationBell from "@/components/NotificationBell";
import * as RankEngine from "@/lib/rankEngine";

function NavbarContent() {
  const { user, isAdmin, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [userMenu, setUserMenu] = useState(false);

  // 🌟 OMNI-MATRIX STATE
  const [role, setRole] = useState<"guest" | "host">("guest");
  const [activeMode, setActiveMode] = useState<"guest" | "host">("guest");
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", handler, { passive: true });
    return () => window.removeEventListener("scroll", handler);
  }, []);

  useEffect(() => {
    if (!userMenu) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element).closest("[data-usermenu]")) setUserMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [userMenu]);

  useEffect(() => { setOpen(false); }, [pathname]);

  // 🌟 FETCH ROLE & SET CONTEXT
  useEffect(() => {
    if (!user) return;
    let isMounted = true;
    const fetchUserRole = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists() && isMounted) {
          const data = snap.data();
          setRole(data.role || "guest");
          // Force visual sync if they manually type a host URL
          if (pathname.startsWith("/host")) {
            setActiveMode("host");
          } else {
            setActiveMode(data.activeMode || "guest");
          }
        }
      } catch (error) {
        console.error("Matrix Sync Error:", error);
      }
    };
    fetchUserRole();
    return () => { isMounted = false; };
  }, [user, pathname]);

  // 🌟 ZERO-CRASH ROUTING ENGINE (Fixes the Phantom Loop)
  const handleListPropertyClick = async (e: React.MouseEvent) => {
    e.preventDefault(); 
    if (!user) {
      router.push("/host");
      return;
    }
    try {
      await setDoc(doc(db, "users", user.uid), { 
        role: "host", 
        activeMode: "host" 
      }, { merge: true });
      
      setRole("host");
      setActiveMode("host");
      router.push("/host/listings");
      setOpen(false);
    } catch (error) {
      console.error("Routing failure:", error);
    }
  };

  const toggleMode = async () => {
    if (!user) return;
    setSwitching(true);
    const newMode = activeMode === "host" ? "guest" : "host";
    
    try {
      await updateDoc(doc(db, "users", user.uid), { activeMode: newMode });
      setActiveMode(newMode);
      router.push(newMode === "host" ? "/host/listings" : "/venues");
      setOpen(false);
    } catch (e) {
      console.error(e);
    } finally {
      setSwitching(false);
    }
  };
      return (
    <>
      <header
        className={`sticky top-0 z-50 bg-white/97 backdrop-blur-lg border-b border-slate-200 transition-shadow ${scrolled ? "shadow-md" : ""}`}
        role="banner"
      >
        <div className="container flex items-center justify-between h-16 max-w-7xl mx-auto px-5">
          <Link href="/" className="flex items-center gap-2.5 flex-shrink-0" {...RankEngine.generateVoiceProps("Go to", "Home Page")}>
            <Image src="/logo.png" alt="Citiviser" width={36} height={36} className="rounded-xl" priority />
            <span className="font-display font-black text-lg text-slate-900 leading-none hidden sm:block">CITIVISER</span>
          </Link>

          {/* DYNAMIC DESKTOP NAVIGATION */}
          <nav className="hidden md:flex items-center gap-2" role="navigation">
            {activeMode === "host" ? (
              <>
                <Link href="/host/listings" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/listings") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Properties</Link>
                <Link href="/host/bookings" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/bookings") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Financial Ledger</Link>
              </>
            ) : (
              <>
                <Link href="/venues" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/venues") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Explore Venues</Link>
                <Link href="/guest" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname === "/guest" ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>My Tickets</Link>
              </>
            )}
          </nav>

          <div className="flex items-center gap-3">
            {!user ? (
              <>
                <button onClick={handleListPropertyClick} className="hidden md:flex text-sm font-bold text-[#0A4D92] hover:text-[#06305e] transition-colors">List your Venue</button>
                <button onClick={() => setShowLogin(true)} className="px-5 py-2.5 rounded-xl bg-[#0A4D92] text-white font-bold text-sm shadow-md hover:-translate-y-0.5 transition-all">Sign In</button>
              </>
            ) : (
              <>
                {role === "host" ? (
                  <button onClick={toggleMode} disabled={switching} className="hidden sm:flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black uppercase tracking-widest rounded-full transition-all">
                    <RefreshCw className={`w-3.5 h-3.5 ${switching ? "animate-spin" : ""}`} />
                    Switch to {activeMode === "host" ? "Guest" : "Hosting"}
                  </button>
                ) : (
                  <button onClick={handleListPropertyClick} className="hidden sm:block text-xs font-black uppercase tracking-widest text-[#0A4D92] hover:bg-[#0A4D92]/10 px-3 py-1.5 rounded-lg transition-colors">
                    Upgrade to Host
                  </button>
                )}

                <NotificationBell />

                <div className="relative" data-usermenu>
                  <button onClick={() => setUserMenu(v => !v)} className="flex items-center gap-2 rounded-full border-2 border-slate-200 hover:border-[#0A4D92] transition-colors p-0.5">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="Profile" className="w-8 h-8 rounded-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-black text-sm">
                        {getInitials(user.displayName ?? user.email ?? "U")}
                      </div>
                    )}
                  </button>

                  {userMenu && (
                    <div className="absolute right-0 top-full mt-3 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-50 animate-fade-in">
                      <div className="px-4 py-3 border-b border-slate-100 mb-1">
                        <p className="text-sm font-black text-slate-900 truncate">{user.displayName ?? "User"}</p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                      </div>
                      
                      {isAdmin && (
                        <Link href="/admin" onClick={() => setUserMenu(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-black text-[#0A4D92] hover:bg-slate-50">
                          ⚙️ Admin Dashboard
                        </Link>
                      )}
                      
                      <button onClick={() => { logout(); setUserMenu(false); }} className="w-full text-left flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors">
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Mobile Hamburger */}
            <button onClick={() => setOpen(v => !v)} className="md:hidden w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center border border-slate-200">
              {open ? <X className="w-5 h-5 text-slate-600" /> : <Menu className="w-5 h-5 text-slate-600" />}
            </button>
          </div>
        </div>

        {/* DYNAMIC MOBILE MENU */}
        {open && (
          <div className="md:hidden border-t border-slate-200 bg-white p-4 flex flex-col gap-2 shadow-lg animate-fade-in">
            {activeMode === "host" ? (
              <>
                <Link href="/host/listings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900">Properties</Link>
                <Link href="/host/bookings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900">Financial Ledger</Link>
              </>
            ) : (
              <>
                <Link href="/venues" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900">Explore Venues</Link>
                <Link href="/guest" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900">My Tickets</Link>
              </>
            )}
            
            {!user ? (
              <>
                <button onClick={handleListPropertyClick} className="w-full text-left px-4 py-3.5 rounded-xl text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/10 mt-2">List My Property — Free</button>
                <button onClick={() => { setShowLogin(true); setOpen(false); }} className="w-full mt-2 px-4 py-3.5 rounded-xl text-sm font-black bg-[#0A4D92] text-white shadow-md">Sign In</button>
              </>
            ) : (
              <button onClick={role === "host" ? toggleMode : handleListPropertyClick} className="w-full text-left px-4 py-3.5 rounded-xl text-sm font-black uppercase tracking-widest text-[#0A4D92] bg-[#0A4D92]/5 mt-2 flex items-center justify-between">
                {role === "host" ? `Switch to ${activeMode === "host" ? "Guest View" : "Hosting View"}` : "Upgrade to Host Account"}
                <RefreshCw className={`w-4 h-4 ${switching ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
        )}
      </header>

      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </>
  );
}

export default function Navbar() {
  return (
    <Suspense fallback={<header className="sticky top-0 z-50 bg-white/97 backdrop-blur-lg border-b border-slate-200 h-16" />}>
      <NavbarContent />
    </Suspense>
  );
                }
            
