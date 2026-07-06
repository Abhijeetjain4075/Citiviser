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
  // FIX (multi-admin): tracks the REAL Firebase custom claim (set via
  // app/actions/admin.ts's setAdminClaim), not just the bootstrap email
  // match. A newly-promoted admin whose email isn't NEXT_PUBLIC_ADMIN_EMAIL
  // needs this to see correct admin UI once their token refreshes.
  const [hasAdminClaim, setHasAdminClaim] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (u) {
        setUser(u);

        // FIX Q4: Set HttpOnly cookie via server-side session route
        // Old: document.cookie = `citiviser_token=...` (JS-readable, XSS risk)
        // New: POST to /api/auth/session which sets HttpOnly; Secure; SameSite=Strict
        //
        // FIX (found via tsc during test-suite setup): the previous version
        // referenced `tokenResult` again below, outside the try block it was
        // declared in — a real TS2304 scope error that would have failed
        // Vercel's build. Using the `hasAdminClaim` React state directly
        // instead would have its own bug: setHasAdminClaim() doesn't apply
        // synchronously, so reading the state right after setting it would
        // still show the previous render's stale value. `claimIsAdmin` is a
        // plain variable, set once inside the try block and read after it,
        // giving both setHasAdminClaim() and the isRealAdmin computation
        // below the same fresh value with neither problem.
        let claimIsAdmin = false;
        try {
          const tokenResult = await u.getIdTokenResult();
          claimIsAdmin = tokenResult.claims.admin === true;
          setHasAdminClaim(claimIsAdmin);
          await fetch("/api/auth/session", {
            method:  "POST",
            headers: { "Content-Type": "application/json" },
            body:    JSON.stringify({ token: tokenResult.token }),
          });
        } catch (err) {
          console.error("Session cookie sync failed:", err);
        }

        // FIX (multi-admin, found during audit of the parallel session's
        // work): hasAdminClaim was being fetched correctly here but was
        // never actually incorporated into `role` or the exposed `isAdmin`
        // below (both only ever checked the bootstrap email match). This
        // meant a custom-claims-promoted admin would have working SERVER
        // actions (lib/auth.ts's requireAdmin() correctly checks the claim
        // from the verified session cookie) but would be incorrectly
        // gated OUT of the client-side admin UI entirely, including
        // /admin/team itself — the exact page meant to manage this system.
        const isRealAdmin = checkIsAdmin(u.email) || claimIsAdmin;

        // Role resolution — preserve existing host role, never downgrade
        const userRef  = doc(db, "users", u.uid);
        const userSnap = await getDoc(userRef);
        let assignedRole: AuthContextType["role"] = isRealAdmin ? "admin" : "customer";

        if (userSnap.exists() && userSnap.data().role) {
          const existingRole = userSnap.data().role;
          assignedRole = isRealAdmin ? "admin" : existingRole;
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

  // Token refresh — sync fresh token to HttpOnly cookie every 55 minutes.
  // FIX (multi-admin): also re-checks the admin custom claim on this same
  // cycle via getIdTokenResult(true), not just getIdToken(true). Without
  // this, a newly-promoted admin's client-side isAdmin would only ever
  // update on a full sign-out/sign-in, even though their underlying
  // Firebase ID token refreshes automatically every 55 minutes anyway.
  useEffect(() => {
    const interval = setInterval(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      try {
        const tokenResult = await currentUser.getIdTokenResult(true);
        setHasAdminClaim(tokenResult.claims.admin === true);
        await fetch("/api/auth/session", {
          method:  "POST",
          headers: { "Content-Type": "application/json" },
          body:    JSON.stringify({ token: tokenResult.token }),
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
      // FIX: was checkIsAdmin(user?.email) alone -- ignored hasAdminClaim
      // entirely, meaning a promoted (non-bootstrap-email) admin would
      // never see isAdmin=true client-side no matter what their real
      // Firebase custom claim said.
      isAdmin: checkIsAdmin(user?.email) || hasAdminClaim,
      loginGoogle, logout,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
