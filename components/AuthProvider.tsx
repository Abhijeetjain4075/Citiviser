"use client";
// components/AuthProvider.tsx — Contextual Identity & Auth Matrix

import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, User } from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db, gProvider } from "@/lib/firebase";

// Global Admin Definition
const ADMIN_EMAIL = "therealabhijeetjain@gmail.com" as const;

function checkIsAdmin(email: string | null | undefined): boolean {
  return !!email && email === ADMIN_EMAIL;
}

// 🌟 UPGRADE: Added `role` to the Context so all components can read it for free
interface AuthContextType {
  user: User | null;
  role: "admin" | "host" | "customer" | "guest" | null; 
  loading: boolean;
  isAdmin: boolean;
  loginGoogle: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, role: null, loading: true, isAdmin: false,
  loginGoogle: async () => {}, logout: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AuthContextType["role"]>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);
        
        // 1. Secure Cookie Injection
        const token = await u.getIdToken();
        document.cookie = `citiviser_token=${token}; path=/; max-age=3600; SameSite=Strict`;
        document.cookie = `citiviser_email=${u.email}; path=/; max-age=3600; SameSite=Strict`;

        // 2. The Contextual Identity Check (Zero-Bleed Memory)
        const userRef = doc(db, "users", u.uid);
        const userSnap = await getDoc(userRef);
        
        // 3. Prevent Host Erasure: Check what they already are before overwriting
        let assignedRole: AuthContextType["role"] = checkIsAdmin(u.email) ? "admin" : "customer";
        
        if (userSnap.exists() && userSnap.data().role) {
          // If they are already a Host in the database, preserve their Host status
          const existingRole = userSnap.data().role;
          assignedRole = checkIsAdmin(u.email) ? "admin" : existingRole;
        }

        setRole(assignedRole);

        // 4. Update the Ledger without destroying their identity
        await setDoc(userRef, {
          uid: u.uid,
          email: u.email,
          displayName: u.displayName,
          photoURL: u.photoURL,
          role: assignedRole, 
          updatedAt: serverTimestamp(),
        }, { merge: true });

        setLoading(false);
      } else {
        // Purge identity on logout
        setUser(null);
        setRole(null);
        document.cookie = "citiviser_token=; path=/; max-age=0";
        document.cookie = "citiviser_email=; path=/; max-age=0";
        setLoading(false);
      }
    });

    return () => unsub();
  }, []);

  // 5. Token Refresh Matrix (Protects Escrow Sessions)
  useEffect(() => {
    const interval = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const freshToken = await currentUser.getIdToken(true);
        document.cookie = `citiviser_token=${freshToken}; path=/; max-age=3600; SameSite=Strict`;
      } catch { /* silent — user may have signed out */ }
    }, 55 * 60 * 1000); 
    return () => clearInterval(interval);
  }, []);

  const loginGoogle = async () => { await signInWithPopup(auth, gProvider); };
  const logout = async () => { await signOut(auth); };

  return (
    <AuthContext.Provider value={{
      user,
      role, // 🌟 Now available globally to SiloRedirector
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

