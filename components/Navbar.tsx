"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/components/AuthProvider";
import { getInitials } from "@/lib/utils";
import { Menu, X, ChevronDown, RefreshCw, UserCircle } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import NotificationBell from "@/components/NotificationBell";

function NavbarContent() {
  const { user, isAdmin, logout } = useAuth();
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

  // 🌟 FETCH ROLE
  useEffect(() => {
    if (!user) return;
    let isMounted = true;
    const fetchUserRole = async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        if (snap.exists() && isMounted) {
          const data = snap.data();
          setRole(data.role || "guest");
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

  // 🌟 BACKGROUND UPGRADE ENGINE (Zero-Block Routing)
  const handleUpgradeClick = () => {
    if (!user) return;
    // Fires instantly, runs in background. Does NOT block the Next.js Link.
    setDoc(doc(db, "users", user.uid), { role: "host", activeMode: "host" }, { merge: true })
      .catch(err => console.warn("Sync:", err));
    
    setRole("host");
    setActiveMode("host");
    setOpen(false);
  };

  const toggleMode = () => {
    if (!user) return;
    setSwitching(true);
    const newMode = activeMode === "host" ? "guest" : "host";
    setActiveMode(newMode);
    
    updateDoc(doc(db, "users", user.uid), { activeMode: newMode })
      .catch(err => console.warn("Mode:", err))
      .finally(() => setSwitching(false));
    setOpen(false);
  };

  return (
    <>
      <header className={`sticky top-0 z-50 bg-white/97 backdrop-blur-lg border-b border-slate-200 transition-shadow ${scrolled ? "shadow-md" : ""}`} role="banner">
        <div className="container flex items-center justify-between h-16 max-w-7xl mx-auto px-5">
          <Link href="/" className="flex items-center gap-2.5 flex-shrink-0">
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
                <Link href="/host" className="hidden md:flex text-sm font-bold text-[#0A4D92] hover:text-[#06305e] transition-colors">List your Venue</Link>
                <button type="button" onClick={() => setShowLogin(true)} className="px-5 py-2.5 rounded-xl bg-[#0A4D92] text-white font-bold text-sm shadow-md hover:-translate-y-0.5 transition-all">Sign In</button>
              </>
            ) : (
              <>
                {role === "host" ? (
                  <Link href={activeMode === "host" ? "/venues" : "/host/listings"} onClick={toggleMode} className="hidden sm:flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black uppercase tracking-widest rounded-full transition-all">
                    <RefreshCw className={`w-3.5 h-3.5 ${switching ? "animate-spin" : ""}`} />
                    Switch to {activeMode === "host" ? "Guest" : "Hosting"}
                  </Link>
                ) : (
                  <Link href="/host/listings" onClick={handleUpgradeClick} className="hidden sm:block text-xs font-black uppercase tracking-widest text-[#0A4D92] hover:bg-[#0A4D92]/10 px-3 py-1.5 rounded-lg transition-colors">
                    Upgrade to Host
                  </Link>
                )}

                <NotificationBell />

                <div className="relative" data-usermenu>
                  <button type="button" onClick={() => setUserMenu(v => !v)} className="flex items-center gap-2 rounded-full border-2 border-slate-200 hover:border-[#0A4D92] transition-colors p-0.5">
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
                      <button type="button" onClick={() => { logout(); setUserMenu(false); }} className="w-full text-left flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors">
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Mobile Hamburger */}
            <button type="button" onClick={() => setOpen(v => !v)} className="md:hidden w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center border border-slate-200">
              {open ? <X className="w-5 h-5 text-slate-600" /> : <Menu className="w-5 h-5 text-slate-600" />}
            </button>
          </div>
        </div>

        {/* DYNAMIC MOBILE MENU */}
        {open && (
          <div className="md:hidden border-t border-slate-200 bg-white p-4 flex flex-col gap-2 shadow-lg animate-fade-in">
            {activeMode === "host" ? (
              <>
                <Link href="/host/listings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Properties</Link>
                <Link href="/host/bookings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Financial Ledger</Link>
              </>
            ) : (
              <>
                <Link href="/venues" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Explore Venues</Link>
                <Link href="/guest" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">My Tickets</Link>
              </>
            )}
            
            {!user ? (
              <>
                <Link href="/host" onClick={() => setOpen(false)} className="w-full text-left px-4 py-3.5 rounded-xl text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/10 mt-2 block">List My Property — Free</Link>
                <button type="button" onClick={() => { setShowLogin(true); setOpen(false); }} className="w-full mt-2 px-4 py-3.5 rounded-xl text-sm font-black bg-[#0A4D92] text-white shadow-md text-left">Sign In</button>
              </>
            ) : (
              <Link href={role === "host" ? (activeMode === "host" ? "/venues" : "/host/listings") : "/host/listings"} onClick={role === "host" ? toggleMode : handleUpgradeClick} className="w-full text-left px-4 py-3.5 rounded-xl text-sm font-black uppercase tracking-widest text-[#0A4D92] bg-[#0A4D92]/5 mt-2 flex items-center justify-between">
                {role === "host" ? `Switch to ${activeMode === "host" ? "Guest View" : "Hosting View"}` : "Upgrade to Host Account"}
                <RefreshCw className={`w-4 h-4 ${switching ? "animate-spin" : ""}`} />
              </Link>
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
      
