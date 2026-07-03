"use client";
// components/AuthProvider.tsx — Contextual Identity & Auth Matrix
// FIX Q4:  Cookie is now set HttpOnly via /api/auth/session (server-side),
//          making it invisible to JavaScript and immune to XSS token theft.
//          Removed document.cookie assignments.
// FIX P3-4: Removed hardcoded admin email string from client bundle.
//           Admin check now reads NEXT_PUBLIC_ADMIN_EMAIL env var, falling back
//           to a non-matching string so access is denied if env var is absent.

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, gProvider } from "@/lib/firebase";

// FIX P3-4: Admin email from env var — not hardcoded in client bundle
const ADMIN_EMAIL = process.env.NEXT_PUBLIC_ADMIN_EMAIL ?? "__no_admin__";

function checkIsAdmin(email: string | null | undefined): boolean {
  return !!email && email === ADMIN_EMAIL;
}

interface AuthContextType {
  user:       User | null;
  role:       "admin" | "host" | "customer" | "guest" | null;
  loading:    boolean;
  isAdmin:    boolean;
  loginGoogle: () => Promise<void>;
  logout:      () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, role: null, loading: true, isAdmin: false,
  loginGoogle: async () => {}, logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,    setUser]    = useState<User | null>(null);
  const [role,    setRole]    = useState<AuthContextType["role"]>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);

        // FIX Q4: Set HttpOnly cookie via server-side session route
        // Old: document.cookie = `citiviser_token=...` (JS-readable, XSS risk)
        // New: POST to /api/auth/session which sets HttpOnly; Secure; SameSite=Strict
        try {
          const token = await u.getIdToken();
          await fetch("/api/auth/session", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify({ token }),
          });
        } catch (err) {
          console.error("Session cookie sync failed:", err);
        }

        // Role resolution — preserve existing host role, never downgrade
        const userRef  = doc(db, "users", u.uid);
        const userSnap = await getDoc(userRef);
        let assignedRole: AuthContextType["role"] = checkIsAdmin(u.email) ? "admin" : "customer";

        if (userSnap.exists() && userSnap.data().role) {
          const existingRole = userSnap.data().role;
          assignedRole = checkIsAdmin(u.email) ? "admin" : existingRole;
        }

        setRole(assignedRole);

        await setDoc(userRef, {
          uid:         u.uid,
          email:       u.email,
          displayName: u.displayName,
          photoURL:    u.photoURL,
          role:        assignedRole,
          updatedAt:   serverTimestamp(),
        }, { merge: true });

        setLoading(false);
      } else {
        setUser(null);
        setRole(null);

        // FIX Q4: Clear HttpOnly cookie via server-side session route
        try {
          await fetch("/api/auth/session", { method: "DELETE" });
        } catch {}

        setLoading(false);
      }
    });
    return () => unsub();
  }, []);

  // Token refresh — sync fresh token to HttpOnly cookie every 55 minutes
  useEffect(() => {
    const interval = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const freshToken = await currentUser.getIdToken(true);
        await fetch("/api/auth/session", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ token: freshToken }),
        });
      } catch { /* silent — user may have signed out */ }
    }, 55 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  const loginGoogle = async () => { await signInWithPopup(auth, gProvider); };
  const logout      = async () => { await signOut(auth); };

  return (
    <AuthContext.Provider value={{
      user, role, loading,
      isAdmin: checkIsAdmin(user?.email),
      loginGoogle, logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
