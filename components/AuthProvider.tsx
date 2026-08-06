"use client";
// components/AuthProvider.tsx — Supabase auth context
//
// Migrated from Firebase Auth to Supabase Auth. The Supabase user
// is wrapped in a thin type that exposes both:
//   • .id   (Supabase UUID)
//   • .uid  (Firebase API compat — many consumer components still use this)
//   • .phoneNumber, .displayName, .photoURL (additional Firebase compat aliases)
// so the rest of the codebase doesn't have to change.

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, User as SupabaseUser } from "@supabase/supabase-js";
import { getSupabaseBrowser } from "@/lib/supabase/client";

type Role = "admin" | "host" | "customer" | "guest";

export interface AppUser {
  // Supabase fields
  id:               string;
  email:            string | null;
  phone:            string | null;
  emailVerified:    boolean;
  createdAt:        string;
  updatedAt:        string;
  // Firebase-compat aliases
  uid:              string;       // alias of .id
  phoneNumber:      string | null; // alias of .phone
  displayName:      string | undefined; // alias of name
  photoURL:         string | undefined; // alias of photo
}

function wrap(supabaseUser: SupabaseUser | null): AppUser | null {
  if (!supabaseUser) return null;
  const name = supabaseUser.user_metadata?.full_name ?? supabaseUser.user_metadata?.name;
  const photo = supabaseUser.user_metadata?.avatar_url;
  return {
    id:            supabaseUser.id,
    email:         supabaseUser.email ?? null,
    phone:         supabaseUser.phone ?? null,
    emailVerified: !!supabaseUser.email_confirmed_at,
    createdAt:     supabaseUser.created_at,
    updatedAt:     supabaseUser.updated_at ?? supabaseUser.created_at,
    // Firebase-compat aliases
    uid:           supabaseUser.id,
    phoneNumber:   supabaseUser.phone ?? null,
    displayName:   name,
    photoURL:      photo,
  };
}

interface AuthContextType {
  user:        AppUser | null;
  session:     Session | null;
  role:        Role | null;
  loading:     boolean;
  isAdmin:     boolean;
  isHost:      boolean;
  loginGoogle: () => Promise<void>;
  loginEmail:  (email: string) => Promise<void>;
  logout:      () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user:        null,
  session:     null,
  role:        null,
  loading:     true,
  isAdmin:     false,
  isHost:      false,
  loginGoogle: async () => {},
  loginEmail:  async () => {},
  logout:      async () => {},
});

const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? "__no_admin__";

function deriveRole(email: string | null | undefined): Role {
  if (!email) return "guest";
  if (email === ADMIN_EMAIL) return "admin";
  return "customer";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabaseBrowser();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted) {
        setSession(data.session);
        setLoading(false);
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (mounted) {
        setSession(newSession);
        setLoading(false);
      }
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase]);

  const supabaseUser = session?.user ?? null;
  const user         = wrap(supabaseUser);
  const email        = user?.email ?? null;
  const role         = deriveRole(email);
  const isAdmin      = role === "admin";
  const isHost       = role === "host" || isAdmin;

  const loginGoogle = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  const loginEmail = async (email: string) => {
    await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
    });
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, session, role, loading, isAdmin, isHost, loginGoogle, loginEmail, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
