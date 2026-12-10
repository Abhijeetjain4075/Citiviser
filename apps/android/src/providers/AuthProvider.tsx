import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { apiRequest } from "@/src/lib/api";
import { getSupabase, isSupabaseConfigured } from "@/src/lib/supabase";
import type { AccountProfile } from "@/src/types";

WebBrowser.maybeCompleteAuthSession();

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: AccountProfile | null;
  loading: boolean;
  isSignedIn: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let subscription: { unsubscribe: () => void } | undefined;

    async function initialize() {
      if (!isSupabaseConfigured) {
        if (active) setLoading(false);
        return;
      }

      const supabase = getSupabase();
      const { data, error } = await supabase.auth.getSession();
      if (active) {
        if (!error) setSession(data.session);
        setLoading(false);
      }

      const listener = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!active) return;
        setSession(nextSession);
        if (!nextSession) setProfile(null);
        setLoading(false);
      });
      subscription = listener.data.subscription;
    }

    void initialize().catch(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!session?.access_token) {
      setProfile(null);
      return;
    }
    try {
      const result = await apiRequest<{ user: AccountProfile }>("/api/mobile/v1/me", {
        accessToken: session.access_token,
      });
      setProfile(result.user);
    } catch {
      // Auth remains usable when the optional profile endpoint is temporarily
      // unavailable; role-gated features stay hidden until profile refresh.
      setProfile(null);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await getSupabase().auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw error;
  }, []);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const redirectTo = Linking.createURL("auth/callback");
    const { data, error } = await getSupabase().auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { full_name: name.trim() },
        emailRedirectTo: redirectTo,
      },
    });
    if (error) throw error;
    return Boolean(data.session);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const redirectTo = Linking.createURL("auth/callback");
    const { data, error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        skipBrowserRedirect: true,
      },
    });
    if (error) throw error;
    if (!data.url) throw new Error("Google sign-in did not return an authorization URL.");

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== "success") {
      throw new Error("Google sign-in was cancelled.");
    }

    const parsed = Linking.parse(result.url);
    const code = parsed.queryParams?.code;
    if (typeof code !== "string" || !code) {
      throw new Error("The sign-in callback did not contain an authorization code.");
    }

    const exchanged = await getSupabase().auth.exchangeCodeForSession(code);
    if (exchanged.error) throw exchanged.error;
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw error;
    setProfile(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({
    session,
    user: session?.user ?? null,
    profile,
    loading,
    isSignedIn: Boolean(session?.user),
    signIn,
    signUp,
    signInWithGoogle,
    signOut,
    refreshProfile,
  }), [session, profile, loading, signIn, signUp, signInWithGoogle, signOut, refreshProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be rendered inside AuthProvider.");
  return context;
}
