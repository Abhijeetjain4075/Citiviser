"use client";
// components/Navbar.tsx
// Role comes directly from useAuth() (Supabase claims + users-row merge) —
// no per-render fetches.

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { getInitials } from "@/lib/utils";
import { Menu, X, ShieldCheck } from "lucide-react";
import LoginModal from "@/components/LoginModal";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import NotificationBell from "@/components/NotificationBell";

function NavbarContent() {
  const { user, role, isAdmin, logout, loading: authLoading } = useAuth();
  const pathname = usePathname();
  
  const [open,      setOpen]      = useState(false);
  const [scrolled,  setScrolled]  = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [userMenu,  setUserMenu]  = useState(false);
  const [photoBroken, setPhotoBroken] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  useEscapeKey(userMenu, () => setUserMenu(false));
  // The mobile sheet is a disclosure, not a dialog: Escape closes it and focus
  // returns to the toggle, and opening it moves focus to the first link so a
  // keyboard user is not left behind on the header.
  useEscapeKey(open, () => {
    setOpen(false);
    menuButtonRef.current?.focus();
  });

  useEffect(() => {
    if (!open) return;
    mobileMenuRef.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [open]);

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

  // Treat admin and host roles as "host" silo for nav purposes
  const isHostSilo = role === "host" || role === "admin";

  return (
    <>
      <header className={`sticky top-0 z-nav bg-white/[0.97] backdrop-blur-lg border-b border-slate-200 transition-shadow ${scrolled ? "shadow-md" : ""}`} role="banner">
        <div className="container flex items-center justify-between h-16 max-w-page mx-auto px-5">
          <Link href="/" className="flex items-center gap-2.5 flex-shrink-0">
            <Image src="/logo.png" alt="Citiviser" width={36} height={36} className="rounded-xl" priority />
            <span className="font-display font-black text-lg text-slate-900 leading-none hidden sm:block">CITIVISER</span>
          </Link>

          {/* DYNAMIC DESKTOP NAVIGATION */}
          <nav className="hidden md:flex items-center gap-2" role="navigation">
            {isHostSilo && user ? (
              // HOST SILO LINKS
              <>
                <Link href="/venues" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/venues") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Explore Venues</Link>
                <Link href="/host/listings" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/listings") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Properties</Link>
                <Link href="/host/bookings" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/bookings") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Financial Ledger</Link>
              </>
            ) : (
              // GUEST SILO LINKS
              <>
                <Link href="/venues" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname.includes("/venues") ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>Explore Venues</Link>
                {user && <Link href="/guest" className={`px-4 py-2 rounded-xl text-sm font-bold transition-all ${pathname === "/guest" ? "bg-[#0A4D92]/10 text-[#0A4D92]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"}`}>My Tickets</Link>}
              </>
            )}
          </nav>

          <div className="flex items-center gap-3">
            {authLoading ? (
              <div className="w-28 h-10 rounded-xl bg-slate-100 animate-pulse" role="status">
                <span className="sr-only">Loading account</span>
              </div>
            ) : !user ? (
              <>
                <Link href="/host" className="hidden md:flex text-sm font-bold text-[#0A4D92] hover:text-[#06305e] transition-colors">List your Venue</Link>
                <button type="button" onClick={() => setShowLogin(true)} className="px-5 py-2.5 rounded-xl bg-[#0A4D92] text-white font-bold text-sm shadow-md hover:-translate-y-0.5 transition-all">Sign In</button>
              </>
            ) : (
              <>
                {/* Visual Role Badge */}
                <span className="hidden sm:flex items-center px-3 py-1 bg-slate-100 border border-slate-200 text-slate-500 text-micro font-black uppercase tracking-widest rounded-lg">
                  {isHostSilo ? "Partner Account" : "Guest Account"}
                </span>

                <NotificationBell />

                <div className="relative" data-usermenu>
                  <button
                    type="button"
                    onClick={() => setUserMenu(v => !v)}
                    aria-label="Account menu"
                    aria-haspopup="true"
                    aria-expanded={userMenu}
                    className="flex items-center gap-2 rounded-full border-2 border-slate-200 hover:border-[#0A4D92] transition-colors p-0.5"
                  >
                    {user.photoURL && !photoBroken ? (
                      <Image src={user.photoURL} alt="Profile" width={32} height={32} unoptimized onError={() => setPhotoBroken(true)} className="w-8 h-8 rounded-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 font-black text-sm">
                        {getInitials(user.displayName ?? user.email ?? "U")}
                      </div>
                    )}
                  </button>

                  {userMenu && (
                    <div className="absolute right-0 top-full mt-3 w-56 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-nav animate-fade-in">
                      <div className="px-4 py-3 border-b border-slate-100 mb-1">
                        <p className="text-sm font-black text-slate-900 truncate">{user.displayName ?? "User"}</p>
                        <p className="text-xs text-slate-500 truncate">{user.email}</p>
                      </div>
                      {isAdmin && (
                        <Link href="/admin" onClick={() => setUserMenu(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-black text-[#0A4D92] hover:bg-slate-50">
                          <span aria-hidden="true">⚙️</span> Admin Dashboard
                        </Link>
                      )}
                      <Link href="/settings/connections" onClick={() => setUserMenu(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Connected Applications
                      </Link>
                      <button type="button" onClick={() => { logout(); setUserMenu(false); }} className="w-full text-left flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-red-500 hover:bg-red-50 transition-colors">
                        Sign Out
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Mobile Hamburger */}
            <button
              type="button"
              ref={menuButtonRef}
              onClick={() => setOpen(v => !v)}
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="mobile-navigation"
              className="md:hidden w-10 h-10 rounded-xl bg-slate-50 flex items-center justify-center border border-slate-200"
            >
              {open ? <X className="w-5 h-5 text-slate-600" aria-hidden="true" /> : <Menu className="w-5 h-5 text-slate-600" aria-hidden="true" />}
            </button>
          </div>
        </div>

        {/* DYNAMIC MOBILE MENU */}
        {open && (
          <div
            id="mobile-navigation"
            ref={mobileMenuRef}
            className="md:hidden border-t border-slate-200 bg-white p-4 flex flex-col gap-2 shadow-lg animate-fade-in"
          >
            {isHostSilo && user ? (
              <>
                <Link href="/venues" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Explore Venues</Link>
                <Link href="/host/listings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Properties</Link>
                <Link href="/host/bookings" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Financial Ledger</Link>
                <Link href="/settings/connections" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Connected Applications</Link>
              </>
            ) : (
              <>
                <Link href="/venues" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Explore Venues</Link>
                {user && <Link href="/guest" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">My Tickets</Link>}
                {user && <Link href="/settings/connections" onClick={() => setOpen(false)} className="px-4 py-3.5 rounded-xl text-sm font-bold bg-slate-50 text-slate-900 block">Connected Applications</Link>}
              </>
            )}
            
            {!authLoading && !user && (
              <>
                <Link href="/host" onClick={() => setOpen(false)} className="w-full text-left px-4 py-3.5 rounded-xl text-sm font-bold text-[#0A4D92] bg-[#0A4D92]/10 mt-2 block">List My Property — Free</Link>
                <button type="button" onClick={() => { setShowLogin(true); setOpen(false); }} className="w-full mt-2 px-4 py-3.5 rounded-xl text-sm font-black bg-[#0A4D92] text-white shadow-md text-left">Sign In</button>
              </>
            )}
          </div>
        )}
      </header>

      <LoginModal open={showLogin} onClose={() => setShowLogin(false)} />
    </>
  );
}

// The Suspense fallback is a placeholder, not a second site header: rendering
// it as <header> put two banner landmarks in the server HTML of every page
// until hydration swapped the fallback out.
export default function Navbar() {
  return (
    <Suspense fallback={<div aria-hidden="true" className="sticky top-0 z-nav bg-white/[0.97] backdrop-blur-lg border-b border-slate-200 h-16" />}>
      <NavbarContent />
    </Suspense>
  );
}
