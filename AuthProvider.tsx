"use client";
// components/AuthProvider.tsx — Firebase auth context provider

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User }        from "firebase/auth";
import { doc, setDoc, serverTimestamp }                               from "firebase/firestore";
import { auth, db, gProvider }                                        from "@/lib/firebase";
import { isAdmin }                                                    from "@/lib/auth";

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
        // Persist token in cookie for middleware
        const token = await u.getIdToken();
        document.cookie = `citiviser_token=${token}; path=/; max-age=3600; SameSite=Strict`;
        document.cookie = `citiviser_email=${u.email}; path=/; max-age=3600; SameSite=Strict`;

        // Upsert user doc in Firestore
        await setDoc(doc(db, "users", u.uid), {
          uid:         u.uid,
          email:       u.email,
          displayName: u.displayName,
          photoURL:    u.photoURL,
          role:        isAdmin(u.email) ? "admin" : "customer",
          updatedAt:   serverTimestamp(),
        }, { merge: true });
      } else {
        // Clear cookies on logout
        document.cookie = "citiviser_token=; path=/; max-age=0";
        document.cookie = "citiviser_email=; path=/; max-age=0";
      }
    });
    return () => unsub();
  }, []);

  const loginGoogle = async () => {
    await signInWithPopup(auth, gProvider);
  };

  const logout = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      isAdmin: isAdmin(user?.email),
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
