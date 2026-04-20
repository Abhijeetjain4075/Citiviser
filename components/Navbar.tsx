"use client";
import { useState, useEffect, Suspense } from "react";
import Link                      from "next/link";
import Image                     from "next/image";
import { usePathname }           from "next/navigation";
import { useAuth }               from "@/components/AuthProvider";
import { getInitials }           from "@/lib/utils";
import { Menu, X, ChevronDown }  from "lucide-react";
import LoginModal                from "@/components/LoginModal";
import NotificationBell          from "@/components/NotificationBell";
import { generateVoiceProps }    from "@/lib/rankEngine";

function NavbarContent() {
  const { user, isAdmin, logout } = useAuth();
  const pathname    = usePathname();
  const [open,      setOpen]      = useState(false);
  const [scrolled,  setScrolled]  = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [userMenu,  setUserMenu]  = useState(false);

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", handler, { passive: true });
    return () => window.removeEventListener("scroll", handler);
  }, []);

  // Close user menu when clicking outside
  useEffect(() => {
    if (!userMenu) return;
    const handler = (e: MouseEvent) => {
      if (!(e.target as Element).closest("[data-usermenu]")) setUserMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [userMenu]);

  // Close mobile menu on route change
  useEffect(() => { setOpen(false); }, [pathname]);

  const navLinks = [
    { href: "/venues",  label: "Browse Venues" },
    { href: "/about",   label: "About"          },
    { href: "/contact", label: "Contact"         },
  ];

  // FIX: Admin check done server-side via isAdmin flag from AuthProvider.
  // Personal email no longer hardcoded in client bundle.
  const showAdmin = isAdmin;

  return (
    <>
      <header
        className={`sticky top-0 z-50 bg-white/97 backdrop-blur-lg border-b border-slate-200 transition-shadow ${scrolled ? "shadow-md" : ""}`}
        role="banner"
      >
        <div className="container flex items-center justify-between h-16">

          {/* Logo — FIX: removed "VERIFIED VENUES" subtext that cluttered logo */}
          <Link
            href="/"
            className="flex items-center gap-2.5 flex-shrink-0"
            {...generateVoiceProps("Go to", "Citiviser Home Page")}
          >
            <Image
              src="/logo.png"
              alt="Citiviser"
              width={36}
              height={36}
              className="rounded-xl"
              priority
            />
            <span className="font-display font-black text-[1rem] text-slate-900 leading-none hidden sm:block">
              CITIVISER
            </span>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1" role="navigation" aria-label="Main Navigation">
            {navLinks.map(l => (
              <Link
                key={l.href}
                href={l.href}
                className={`px-3 py-2 rounded-xl text-sm font-semibold transition-all ${
                  pathname.startsWith(l.href)
                    ? "bg-blue-soft text-blue"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
                {...generateVoiceProps("Navigate to", l.label)}
              >
                {l.label}
              </Link>
            ))}
          </nav>

          {/* Right side */}
          <div className="flex items-center gap-2">
            <Link
              href="/host"
              className="hidden md:flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-slate-200 text-sm font-bold text-blue hover:border-blue hover:bg-blue-soft transition-all"
              {...generateVoiceProps("Open", "Host Portal to List Property")}
            >
              🏢 List Property
            </Link>

            {user ? (
              <div className="relative" data-usermenu>
                <button
                  onClick={() => setUserMenu(v => !v)}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl hover:bg-slate-100 transition-all"
                  aria-expanded={userMenu}
                  aria-label="User account menu"
                >
                  {user.photoURL ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.photoURL}
                      alt={`${user.displayName ?? "User"}'s profile`}
                      width={32}
                      height={32}
                      className="rounded-full w-8 h-8 object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-soft to-blue-light flex items-center justify-center text-blue font-black text-sm">
                      {getInitials(user.displayName ?? user.email ?? "U")}
                    </div>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
                </button>

                {userMenu && (
                  <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl border border-slate-200 shadow-card-hover py-2 z-50">
                    <div className="px-3 py-2 border-b border-slate-100">
                      <p className="text-sm font-bold text-slate-900 truncate">{user.displayName ?? "User"}</p>
                      <p className="text-xs text-slate-400 truncate">{user.email}</p>
                    </div>
                    <Link
                      href="/guest"
                      onClick={() => setUserMenu(false)}
                      className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      📅 My Bookings
                    </Link>
                    <Link
                      href="/host"
                      onClick={() => setUserMenu(false)}
                      className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      🏢 Host Portal
                    </Link>
                    {showAdmin && (
                      <Link
                        href="/admin"
                        onClick={() => setUserMenu(false)}
                        className="flex items-center gap-2 px-3 py-2.5 text-sm font-bold text-blue hover:bg-blue-soft"
                      >
                        ⚙️ Admin Dashboard
                      </Link>
                    )}
                    <div className="border-t border-slate-100 mt-1 pt-1">
                      <button
                        onClick={() => { logout(); setUserMenu(false); }}
                        className="w-full text-left flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-red-500 hover:bg-red-50"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => setShowLogin(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-blue to-blue-light text-white font-bold text-sm shadow-blue hover:shadow-blue-lg hover:-translate-y-0.5 transition-all"
                {...generateVoiceProps("Open", "Login Modal")}
              >
                Sign In
              </button>
            )}

            {user && <NotificationBell />}

            {/* Mobile hamburger */}
            <button
              onClick={() => setOpen(v => !v)}
              className="md:hidden w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center"
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={open}
            >
              {open ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu — FIX: includes Sign In for logged-out users */}
        {open && (
          <div
            className="md:hidden border-t border-slate-200 bg-white px-4 py-4 flex flex-col gap-2 animate-fade-in"
            role="navigation"
            aria-label="Mobile Navigation"
          >
            {navLinks.map(l => (
              <Link
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className={`px-4 py-3 rounded-xl text-sm font-bold transition-all ${
                  pathname.startsWith(l.href)
                    ? "bg-blue-soft text-blue"
                    : "text-slate-800 bg-slate-50 hover:bg-blue-soft hover:text-blue"
                }`}
              >
                {l.label}
              </Link>
            ))}
            <Link
              href="/host"
              onClick={() => setOpen(false)}
              className="px-4 py-3 rounded-xl text-sm font-bold text-blue bg-blue-soft"
            >
              🏢 List My Property — Free
            </Link>
            {/* FIX: Sign In button now visible on mobile */}
            {!user && (
              <button
                onClick={() => { setShowLogin(true); setOpen(false); }}
                className="px-4 py-3 rounded-xl text-sm font-bold bg-gradient-to-r from-blue to-blue-light text-white shadow-blue"
              >
                Sign In to Book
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
    <Suspense fallback={
      <header className="sticky top-0 z-50 bg-white/97 backdrop-blur-lg border-b border-slate-200 h-16" />
    }>
      <NavbarContent />
    </Suspense>
  );
}
