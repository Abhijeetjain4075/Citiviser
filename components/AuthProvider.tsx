"use client";
// components/AuthProvider.tsx — Supabase auth context
//
// Migrated from Firebase Auth to Supabase Auth. The Supabase user
// is wrapped in a thin AppUser type that exposes both:
//   • .id   (Supabase UUID)
//   • .uid  (Firebase API compat — many consumer components still use this)
//   • .phoneNumber, .displayName, .photoURL (additional Firebase compat aliases)
// so the rest of the codebase doesn't have to change.
//
// Supabase is the only authentication authority. There is deliberately no
// Firebase/custom-JWT authentication fallback: a missing/broken Supabase
// client results in anonymous mode rather than silently accepting a legacy
// credential.

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { getSupabaseBrowser, isSupabaseConfigured } from "@/lib/supabase/client";
import { toast } from "@/components/Toast";

type Role = "admin" | "host" | "customer" | "guest";
type Session = { user: import("@supabase/supabase-js").User } | null;
type LoginOptions = { name?: string; next?: string };

export interface AppUser {
  id:            string;
  uid:           string;
  email:         string | null;
  phone:         string | null;
  name?:         string;
  photo?:        string;
  emailVerified: boolean;
  // Firebase-compat aliases (read by Navbar, WriteBlogClient, etc.)
  phoneNumber?:  string | null;
  displayName?:  string;
  photoURL?:     string;
  createdAt?:    string;
  updatedAt?:    string;
}

function wrap(supabaseUser: any): AppUser | null {
  if (!supabaseUser) return null;
  const name  = supabaseUser.user_metadata?.full_name ?? supabaseUser.user_metadata?.name;
  const photo = supabaseUser.user_metadata?.avatar_url;
  return {
    id:            supabaseUser.id,
    uid:           supabaseUser.id,
    email:         supabaseUser.email ?? null,
    phone:         supabaseUser.phone ?? null,
    name,
    photo,
    emailVerified: !!supabaseUser.email_confirmed_at,
    // Firebase-compat aliases (consumers may read these too)
    phoneNumber:   supabaseUser.phone ?? null,
    displayName:   name,
    photoURL:      photo,
    createdAt:     supabaseUser.created_at,
    updatedAt:     supabaseUser.updated_at ?? supabaseUser.created_at,
  };
}

interface AuthContextType {
  user:        AppUser | null;
  session:     Session;
  role:        Role | null;
  loading:     boolean;
  isAdmin:     boolean;
  isHost:      boolean;
  configured:  boolean;  // false if Supabase env vars are missing
  loginGoogle: (next?: string) => Promise<void>;
  loginEmail:  (email: string, options?: LoginOptions) => Promise<void>;
  logout:      () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user:        null,
  session:     null,
  role:        null,
  loading:     true,
  isAdmin:     false,
  isHost:      false,
  configured:  false,
  loginGoogle: async () => {},
  loginEmail:  async () => {},
  logout:      async () => {},
});

import { getBootstrapAdminEmail, normalizeEmail } from "@/lib/authCookies";

function deriveRole(supabaseUser: any): Role | null {
  if (!supabaseUser) return null;
  // Break-glass is deliberately lenient here (email match only): the
  // server re-verifies strictly (verified email required), so a UI
  // false-positive can only show buttons that 403 — never grant access.
  // Strictness here would risk hiding admin UI from the founder on
  // provider-claim edge cases.
  const adminEmail = getBootstrapAdminEmail();
  if (adminEmail && normalizeEmail(supabaseUser.email) === adminEmail) {
    return "admin";
  }
  if (supabaseUser.app_metadata?.role === "admin") return "admin";
  if (supabaseUser.app_metadata?.role === "host") return "host";
  return "customer";
}

function callbackUrl(next?: string): string {
  // OAuth must always return to the canonical production origin. Using
  // window.location.origin here is unsafe for Vercel preview/deployment
  // hostnames because the browser can then establish the session on a
  // different hostname and lose it when redirected to production.
  const configured = process.env.NEXT_PUBLIC_SITE_URL || "https://citiviser.vercel.app";
  const base = configured.replace(/\/$/, "");
  const url = new URL("/auth/callback", base);
  if (next?.startsWith("/") && !next.startsWith("//")) {
    url.searchParams.set("next", next);
  }
  return url.toString();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // getSupabaseBrowser returns null if env vars are missing; we
  // accept that and render the children anyway.
  const supabase   = getSupabaseBrowser();
  const configured = isSupabaseConfigured();
  const [session, setSession] = useState<Session>(null);
  const [loading, setLoading] = useState(!!supabase);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let mounted = true;
    let initialResolved = false;
    // Rehydrate from the persistent SSR cookie jar. getSession() restores
    // the client state and can refresh an expired access token; the server
    // remains the final authorization authority via verified claims.
    const revalidate = () => {
      return supabase.auth.getSession().then(async ({ data }: any) => {
        if (!mounted) return;
        if (!data.session) {
          setSession(null);
          setLoading(false);
          return;
        }
        // Confirm the identity with Supabase Auth itself. We do not fall back
        // to Firebase, a legacy JWT, localStorage credentials, or a guessed
        // user object when this check fails.
        const { data: userData, error } = await supabase.auth.getUser();
        if (!mounted) return;
        if (error || !userData?.user) {
          // A transient Auth API failure must not immediately destroy a valid
          // persisted session. Keep the session for server-side verification.
          setSession(data.session);
        } else {
          setSession({ ...data.session, user: userData.user });
        }
        setLoading(false);
      }).catch(() => { if (mounted) setLoading(false); });
    };
    revalidate().finally(() => { initialResolved = true; });
    const onVisible = () => {
      if (!document.hidden) revalidate();
    };
    document.addEventListener("visibilitychange", onVisible);
    const { data: sub } = supabase.auth.onAuthStateChange((event: any, newSession: any) => {
      if (!mounted) return;
      // Do not let the SDK's initial null-state win a race against the
      // explicit session rehydration above. Until that first read resolves,
      // consumers must remain in the loading state rather than opening login UI.
      if (event === "INITIAL_SESSION" && !initialResolved) return;
      setSession(newSession);
      setLoading(false);
    });
    return () => { mounted = false; document.removeEventListener("visibilitychange", onVisible); sub?.subscription?.unsubscribe?.(); };
  }, [supabase]);

  const supabaseUser = (session as any)?.user ?? null;
  const user         = wrap(supabaseUser);
  const [dbRole, setDbRole] = useState<Role | null>(null);
  useEffect(() => {
    let cancelled = false;
    const uid = (supabaseUser as any)?.id;
    if (!supabase || !uid) {
      setDbRole(null);
      return;
    }
    (async () => {
      try {
        const { data } = await supabase
          .from("users")
          .select("role,isHost,isAdmin")
          .eq("id", uid)
          .limit(1)
          .maybeSingle();
        if (cancelled || !data) return;
        if ((data as any).isAdmin) setDbRole("admin");
        else if ((data as any).isHost || (data as any).role === "host") setDbRole("host");
        else setDbRole(null);
      } catch { /* RLS/network — keep claim role */ }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, (supabaseUser as any)?.id]);
  const claimRole = deriveRole(supabaseUser);
  // DB host claims (venue owners) merge with JWT claims; admin always wins.
  const role = claimRole === "admin" || dbRole === "admin" ? "admin" : dbRole === "host" || claimRole === "host" ? "host" : claimRole;
  const isAdmin      = role === "admin";
  const isHost       = role === "host" || isAdmin;

  const loginGoogle = async (next = "/") => {
    if (!supabase) {
      toast.info("Sign-in is temporarily unavailable on this deployment. Please try again later.");
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl(next) },
    });
    if (error) throw error;
  };

  const loginEmail = async (email: string, options: LoginOptions = {}) => {
    if (!supabase) {
      toast.info("Sign-in is temporarily unavailable on this deployment. Please try again later.");
      return;
    }
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: callbackUrl(options.next),
        ...(options.name ? { data: { full_name: options.name } } : {}),
      },
    });
    if (error) throw error;
  };

  const logout = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, session, role, loading, isAdmin, isHost, configured, loginGoogle, loginEmail, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
