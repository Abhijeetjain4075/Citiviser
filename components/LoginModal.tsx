"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { 
  signInWithPopup, GoogleAuthProvider, 
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  updateProfile
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { X, AlertCircle, Loader2, Building2, User } from "lucide-react";
import Image from "next/image";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
}

export default function LoginModal({ open, onClose }: LoginModalProps) {
  const router = useRouter();
  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  
  // 🌟 STRICT SILO STATE: Defaulting to guest, but strictly tracking the active tab
  const [accountType, setAccountType] = useState<"guest" | "host">("guest");
  const [form, setForm] = useState({ name: "", email: "", password: "" });

  // SECURITY: Wipe memory clean when the modal closes to prevent credential leaking
  useEffect(() => {
    if (!open) {
      setForm({ name: "", email: "", password: "" });
      setError("");
      setLoading(false);
    }
  }, [open]);

  if (!open) return null;
    // ── 🛡️ THE ENTERPRISE SILO ENFORCEMENT ENGINE ─────────────────────────────
  const handleAuthSuccess = async (user: any) => {
    try {
      const userRef = doc(db, "users", user.uid);
      const userSnap = await getDoc(userRef);

      // 1. RACE CONDITION FIX: Detect true new users (Google Sign-Ups)
      const creationTime = new Date(user.metadata.creationTime).getTime();
      const lastSignIn = new Date(user.metadata.lastSignInTime).getTime();
      const isBrandNewGoogleAuth = Math.abs(lastSignIn - creationTime) < 5000;

      // 🌟 PATH A: REGISTRATION FLOW (Or fixing missing documents)
      // If it's an explicit email signup (!isLogin) OR a brand new Google signup
      if (!isLogin || isBrandNewGoogleAuth || !userSnap.exists()) {
        
        // Force-merge their chosen tab role into the database, crushing Ghost Documents
        await setDoc(userRef, {
          uid: user.uid,
          email: user.email,
          displayName: user.displayName || form.name || (accountType === "host" ? "Partner" : "Guest"),
          role: accountType, 
          activeMode: accountType, 
          createdAt: new Date().toISOString(),
        }, { merge: true }); 

        onClose();
        router.push(accountType === "host" ? "/host/listings" : "/venues");
        router.refresh();
        return;
      } 
      
      // 🌟 PATH B: LOGIN FLOW (Strict Security Verification)
      const existingData = userSnap.data();
      let existingRole = existingData.role || "guest";

      // LEGACY NORMALIZATION: Prevent the system from crashing on old 'customer' accounts
      if (existingRole === "customer") existingRole = "guest";

      // GOD-MODE VAULT BYPASS: Omnipotent Admin Access
      if (existingRole === "admin") {
          console.log("God-Mode Protocol: Admin Authorized.");
          onClose();
          router.push("/admin");
          router.refresh();
          return; // Instantly unlock the admin portal
      }

      // STRICT SILO CHECK: Block unauthorized cross-portal access (Guest on Host tab, etc.)
      if (existingRole !== accountType) {
        await auth.signOut(); // Sever the connection immediately
        throw new Error(`Account mismatch. This email is registered as a ${existingRole.toUpperCase()}.`);
      }

      // Safe Login
      onClose();
      router.push(accountType === "host" ? "/host/listings" : "/venues");
      router.refresh();
      
    } catch (err: any) {
      console.error("Auth Sync Error:", err);
      setError(err.message || "Failed to authenticate with the network.");
    }
  };
    // ── FIREBASE NETWORK HANDLERS ─────────────────────────────────────────────
  const handleGoogleAuth = async () => {
    setLoading(true); setError("");
    try {
      const provider = new GoogleAuthProvider();
      const result = await signInWithPopup(auth, provider);
      await handleAuthSuccess(result.user);
    } catch (err: any) {
      if (!err.message.includes("closed-by-user")) setError("Google Sign-In failed.");
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true); setError("");
    try {
      if (isLogin) {
        const res = await signInWithEmailAndPassword(auth, form.email, form.password);
        await handleAuthSuccess(res.user);
      } else {
        if (!form.name) throw new Error("Name is required.");
        const res = await createUserWithEmailAndPassword(auth, form.email, form.password);
        
        // Wait for profile update to complete before firing the success pipeline
        await updateProfile(res.user, { displayName: form.name });
        await handleAuthSuccess(res.user);
      }
    } catch (err: any) {
      // Human-readable error translations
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

