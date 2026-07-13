"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { 
  signInWithPopup, GoogleAuthProvider, 
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  updateProfile, signOut
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { X, AlertCircle, Loader2, Building2, User } from "lucide-react";
import Image from "next/image";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  // 🌟 NEW: Sunk-Cost Protectors. Keeps them on the page they were interacting with.
  onSuccessCallback?: () => void; 
  forceType?: "guest" | "host"; 
}

export default function LoginModal({ open, onClose, onSuccessCallback, forceType }: LoginModalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  
  // 🌟 CONTEXT-AWARE ROUTING: Reads URL params (Magic Link) or explicit props
  const defaultType = forceType || (searchParams.get("type") === "host" ? "host" : "guest");
  const [accountType, setAccountType] = useState<"guest" | "host">(defaultType);
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  useEffect(() => {
    if (!open) {
      setForm({ name: "", email: "", password: "" });
      setError("");
      setLoading(false);
    } else {
      // Sync state if modal opens via Magic Link
      setAccountType(defaultType);
    }
  }, [open, defaultType]);

  if (!open) return null;

  // ── 🛡️ THE ESCROW IDENTITY ENGINE ─────────────────────────────
  const handleAuthPipeline = async (user: any) => {
    try {
      const userRef = doc(db, "users", user.uid);
      const userSnap = await getDoc(userRef);

      const creationTime = new Date(user.metadata.creationTime).getTime();
      const lastSignIn = new Date(user.metadata.lastSignInTime).getTime();
      const isBrandNewGoogleAuth = Math.abs(lastSignIn - creationTime) < 5000;

      // 🌟 PATH A: REGISTRATION (Locking in the Role)
      if (!isLogin || isBrandNewGoogleAuth || !userSnap.exists()) {
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || form.name || (accountType === "host" ? "Partner" : "Guest"),
          role: accountType, // Locks them permanently into their silo
          createdAt: new Date().toISOString(),
        }, { merge: true });
      } 
      // 🌟 PATH B: LOGIN (Strict Silo Enforcement)
      else {
        const existingRole = userSnap.data()?.role || "guest";
        
        // God-Mode Bypass
        if (existingRole === "admin") {
          onClose();
          router.push("/admin");
          return;
        }

        // Prevent Guests from logging in on the Host tab (and vice versa)
        const normalizedRole = existingRole === "customer" ? "guest" : existingRole;
        if (normalizedRole !== accountType) {
          await signOut(auth);
          throw new Error(`Account mismatch. This email is registered as a ${normalizedRole.toUpperCase()}. Please switch tabs.`);
        }
      }

      // 🌟 PATH C: THE SUNK-COST REDIRECT
      onClose();
      
      // If the page passed a callback (e.g., "Submit Quote" button), fire it instantly!
      if (onSuccessCallback) {
        onSuccessCallback();
      } else {
        // Fallback to standard routing if no callback was provided
        router.push(accountType === "host" ? "/host/listings" : "/venues");
      }
      
    } catch (err: any) {
      console.error("Auth Sync Error:", err);
      setError(err.message || "Failed to authenticate with the network.");
    } finally {
      setLoading(false);
    }
  };

  // ── NETWORK HANDLERS ─────────────────────────────────────────────
  const handleGoogleAuth = async () => {
    setLoading(true); setError("");
    try {
      const provider = new GoogleAuthProvider();
      // FIX: signInWithPopup's failure can happen INSIDE the popup window's
      // own internal navigation (it passes through Firebase's authDomain
      // handler page as an intermediate step, even for the popup flow, not
      // just signInWithRedirect). If THAT page fails -- most commonly
      // "Unable to process request due to missing initial state," a long-
      // standing, widely-documented Firebase issue tied to modern browsers'
      // storage partitioning, especially common on Android/mobile browsers
      // -- no JS error is ever thrown back to this promise, because the
      // failure occurs in a separate window this code can't see into. The
      // promise can hang indefinitely while the user stares at a broken,
      // unstyled white page in the popup with no way back to the app and
      // this modal stuck on "Signing in...". A timeout is the only way to
      // recover control of the main app's UI when that happens.
      const POPUP_TIMEOUT_MS = 20000;
      const result = await Promise.race([
        signInWithPopup(auth, provider),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("popup-timeout")), POPUP_TIMEOUT_MS)
        ),
      ]);
      await handleAuthPipeline(result.user);
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg.includes("closed-by-user")) {
        // User deliberately cancelled -- no error message needed.
      } else if (msg === "popup-timeout" || msg.includes("missing initial state") || msg.includes("web-storage-unsupported")) {
        // The specific, known failure mode: popup hung or failed internally,
        // most often due to browser storage partitioning. Point directly at
        // the working alternative already in this same modal, rather than
        // a generic "failed" message that leaves the user with no next step.
        setError("Google Sign-In couldn't complete — this can happen due to your browser's privacy settings. Please use email and password below instead.");
      } else {
        setError("Google Sign-In failed. Please try email and password below instead.");
      }
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      if (isLogin) {
        const res = await signInWithEmailAndPassword(auth, form.email, form.password);
        await handleAuthPipeline(res.user);
      } else {
        if (!form.name) throw new Error("Name is required.");
        const res = await createUserWithEmailAndPassword(auth, form.email, form.password);
        await updateProfile(res.user, { displayName: form.name });
        await handleAuthPipeline(res.user);
      }
    } catch (err: any) {
      setError(
        err.message.includes("invalid-credential") ? "Incorrect email or password." : 
        err.message.includes("email-already") ? "Email already in use." : 
        "Authentication failed."
      );
      setLoading(false);
    }
  };

  // ── UI RENDERING ──────────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-[900] bg-[#0b1120]/80 backdrop-blur-md flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-[2rem] w-full max-w-md overflow-hidden shadow-2xl animate-fade-in relative border border-slate-200">
        
        <button onClick={onClose} className="absolute top-4 right-4 w-8 h-8 bg-slate-50 hover:bg-slate-100 rounded-full flex items-center justify-center transition-colors">
          <X className="w-4 h-4 text-slate-500" />
        </button>

        <div className="p-8">
          <h2 className="font-display text-2xl font-black text-slate-900 tracking-tight mb-2">
            {isLogin ? "Welcome Back" : "Join Citiviser"}
          </h2>
          <p className="text-slate-500 text-sm font-medium mb-6">
            {isLogin ? "Securely access your dedicated portal." : "Select your account type to get started."}
          </p>

          {/* 🌟 THE STRICT SILO TOGGLE */}
          <div className="flex p-1 bg-slate-100 rounded-xl mb-6">
            <button 
              type="button"
              onClick={() => { setAccountType("guest"); setError(""); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-bold rounded-lg transition-all ${accountType === "guest" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
            >
              <User className="w-4 h-4" /> Guest
            </button>
            <button 
              type="button"
              onClick={() => { setAccountType("host"); setError(""); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-bold rounded-lg transition-all ${accountType === "host" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
            >
              <Building2 className="w-4 h-4" /> Partner
            </button>
          </div>

          <button type="button" onClick={handleGoogleAuth} disabled={loading} className="w-full flex items-center justify-center gap-3 bg-white border-2 border-slate-200 text-slate-700 font-bold py-3.5 rounded-xl hover:bg-slate-50 transition-colors mb-6 disabled:opacity-50">
            <Image src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" width={20} height={20} unoptimized />
            {isLogin ? `Log In as ${accountType === "guest" ? "Guest" : "Partner"}` : `Sign Up as ${accountType === "guest" ? "Guest" : "Partner"}`}
          </button>

          <div className="relative flex items-center mb-6">
            <div className="flex-grow border-t border-slate-200"></div>
            <span className="flex-shrink-0 mx-4 text-slate-400 text-[10px] font-black uppercase tracking-widest">OR</span>
            <div className="flex-grow border-t border-slate-200"></div>
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-4">
            {!isLogin && (
              <div>
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-1.5">{accountType === "host" ? "Business Name" : "Full Name"}</label>
                <input required type="text" placeholder={accountType === "host" ? "e.g. Royal Banquets" : "e.g. John Doe"} value={form.name} onChange={e => setForm(f => ({...f, name: e.target.value}))} className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3.5 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
              </div>
            )}
            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-1.5">{accountType === "host" ? "Business Email" : "Email Address"}</label>
              <input required type="email" placeholder="email@example.com" value={form.email} onChange={e => setForm(f => ({...f, email: e.target.value}))} className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3.5 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
            </div>
            <div>
              <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-1.5">Password</label>
              <input required type="password" placeholder="••••••••" minLength={6} value={form.password} onChange={e => setForm(f => ({...f, password: e.target.value}))} className="w-full bg-slate-50 border-2 border-slate-100 rounded-xl px-4 py-3.5 text-sm font-semibold outline-none focus:bg-white focus:border-[#0A4D92] transition-colors" />
            </div>

            {error && <div className="flex items-start gap-2 text-xs font-bold text-red-600 bg-red-50 border border-red-100 p-3 rounded-xl"><AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" /> {error}</div>}

            <button type="submit" disabled={loading} className="w-full bg-[#0A4D92] text-white font-black text-sm py-4 rounded-xl shadow-lg hover:-translate-y-0.5 transition-all disabled:opacity-50 flex items-center justify-center gap-2 mt-2">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {isLogin ? "Secure Sign In" : "Create Account"}
            </button>
          </form>

          <p className="text-center text-sm font-medium text-slate-500 mt-6">
            {isLogin ? "Don't have an account?" : "Already have an account?"}
            <button type="button" onClick={() => { setIsLogin(!isLogin); setError(""); }} className="text-[#0A4D92] font-black ml-1.5 hover:underline">
              {isLogin ? "Sign Up" : "Log In"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
    }
                
