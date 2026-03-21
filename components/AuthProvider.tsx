"use client";
// components/AuthProvider.tsx — Firebase auth context

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User }        from "firebase/auth";
import { doc, setDoc, serverTimestamp }                               from "firebase/firestore";
import { auth, db, gProvider }                                        from "@/lib/firebase";

// Only the admin email can see the admin dashboard.
// This value is intentionally public — it is the comparison target, not a secret.
// The /admin route is also protected server-side by middleware + requireAdmin().
const ADMIN_EMAIL = "therealabhijeetjain@gmail.com" as const;

function checkIsAdmin(email: string | null | undefined): boolean {
  return !!email && email === ADMIN_EMAIL;
}

interface AuthContextType {
  user:        User | null;
  loading:     boolean;
  isAdmin:     boolean;
  loginGoogle: () => Promise<void>;
  logout:      () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, loading: true, isAdmin: false,
  loginGoogle: async () => {}, logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,    setUser]    = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setLoading(false);

      if (u) {
        // Set initial cookie
        const token = await u.getIdToken();
        document.cookie = `citiviser_token=${token}; path=/; max-age=3600; SameSite=Strict`;
        document.cookie = `citiviser_email=${u.email}; path=/; max-age=3600; SameSite=Strict`;

        await setDoc(doc(db, "users", u.uid), {
          uid:         u.uid,
          email:       u.email,
          displayName: u.displayName,
          photoURL:    u.photoURL,
          role:        checkIsAdmin(u.email) ? "admin" : "customer",
          updatedAt:   serverTimestamp(),
        }, { merge: true });
      } else {
        document.cookie = "citiviser_token=; path=/; max-age=0";
        document.cookie = "citiviser_email=; path=/; max-age=0";
      }
    });
    return () => unsub();
  }, []);

  // Refresh the auth cookie every 55 minutes so middleware never rejects
  // a still-logged-in user (Firebase tokens last 1hr; we refresh before expiry)
  useEffect(() => {
    const interval = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const freshToken = await currentUser.getIdToken(true); // force refresh
        document.cookie = `citiviser_token=${freshToken}; path=/; max-age=3600; SameSite=Strict`;
      } catch { /* silent — user may have signed out */ }
    }, 55 * 60 * 1000); // 55 minutes
    return () => clearInterval(interval);
  }, []);

  const loginGoogle = async () => { await signInWithPopup(auth, gProvider); };
  const logout      = async () => { await signOut(auth); };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      isAdmin: checkIsAdmin(user?.email),
      loginGoogle,
      logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

