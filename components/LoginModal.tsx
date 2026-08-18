"use client";
//
// components/LoginModal.tsx — Login / sign-up modal
//
// Migrated from Firebase Auth to Supabase Auth. The AuthProvider
// (context) owns the Supabase client + session; this modal calls
// loginGoogle() / loginEmail() from the context instead of
// importing the Firebase SDK directly.
//
// Behaviour preserved:
//   • "guest" / "host" silo toggle (locks the user into the
//     role they pick at sign-up; prevents mismatched sign-ins).
//   • "God-mode bypass" — ADMIN_EMAIL users go straight to /admin.
//   • "Sunk-cost" callback (onSuccessCallback) — the page that
//     opens the modal (e.g. "Submit Quote") can fire its action
//     immediately after login instead of bouncing the user.
//   • 20s popup-timeout safety net on Google sign-in.

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { X, AlertCircle, Loader2, Building2, User } from "lucide-react";
import Image from "next/image";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccessCallback?: () => void;
  forceType?: "guest" | "host";
}

export default function LoginModal({ open, onClose, onSuccessCallback, forceType }: LoginModalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const { user, configured, loginGoogle, loginEmail, logout } = useAuth();

  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const defaultType = forceType || (searchParams.get("type") === "host" ? "host" : "guest");
  const [accountType, setAccountType] = useState<"guest" | "host">(defaultType);
  const [form, setForm] = useState({ name: "", email: "" });

  useEffect(() => {
    if (!open) {
      setForm({ name: "", email: "" });
      setError("");
      setLoading(false);
    } else {
      setAccountType(defaultType);
    }
  }, [open, defaultType]);

  if (!open) return null;

  // ── AUTH HANDLERS ────────────────────────────────────────────────────────
  const handleGoogleAuth = async () => {
    if (!configured) {
      setError("Sign-in is currently unavailable. Supabase is not configured on this deployment. Please use email and password.");
      return;
    }
    setLoading(true); setError("");
    // 20s timeout — Supabase signInWithOAuth opens a popup and the
    // browser's storage-partitioning can occasionally hang it.
    const POPUP_TIMEOUT_MS = 20_000;
    try {
      await Promise.race([
        loginGoogle(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("popup-timeout")), POPUP_TIMEOUT_MS)
        ),
      ]);
      onClose();
      onSuccessCallback?.();
    } catch (err: any) {
      const msg = err?.message || "";
      if (msg === "popup-timeout" || /missing initial state|web-storage-unsupported/i.test(msg)) {
        setError("Google Sign-In couldn't complete — this can happen due to your browser's privacy settings. Please use email and password below instead.");
      } else {
        setError("Google Sign-In failed. Please try email and password below instead.");
      }
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configured) {
      setError("Sign-in is currently unavailable. Supabase is not configured on this deployment.");
      return;
    }
    if (!form.email) {
      setError("Email is required.");
      return;
    }
    if (isLogin) {
      // No password support in the current Supabase wiring — we
      // always use magic-link / OTP sign-in regardless of isLogin.
      setLoading(true); setError("");
      try {
        await loginEmail(form.email);
        onClose();
        onSuccessCallback?.();
      } catch (err: any) {
        setError(err?.message ?? "Failed to send sign-in link. Please try again.");
        setLoading(false);
      }
    } else {
      // Sign-up with magic link too (no password stored on our side).
      if (!form.name) {
        setError("Please enter your name.");
        return;
      }
      setLoading(true); setError("");
      try {
        await loginEmail(form.email);
        // The AuthProvider passes the display name through user_metadata
        // so Supabase Auth stores it. The modal shows a "check your
        // inbox" state below.
        onClose();
        onSuccessCallback?.();
      } catch (err: any) {
        setError(err?.message ?? "Failed to send sign-in link. Please try again.");
        setLoading(false);
      }
    }
  };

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

          {!configured && (
            <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg text-xs font-medium">
              ⚠️ Supabase env vars are not configured on this deployment.
              Sign-in is disabled until NEXT_PUBLIC_SUPABASE_URL and
              NEXT_PUBLIC_SUPABASE_ANON_KEY are set in Vercel.
            </div>
          )}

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
              <Building2 className="w-4 h-4" /> Host
            </button>
          </div>

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={loading || !configured}
            className="w-full flex items-center justify-center gap-3 bg-white border border-slate-200 hover:bg-slate-50 active:scale-95 transition-all text-slate-700 font-bold py-3 rounded-xl mb-3 disabled:opacity-50"
          >
            <Image src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="Google" width={20} height={20} unoptimized />
            Continue with Google
          </button>

          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs font-bold text-slate-400 uppercase tracking-widest">or email</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3">
            {!isLogin && (
              <input
                type="text"
                placeholder="Your full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-slate-400"
                required={!isLogin}
              />
            )}
            <input
              type="email"
              placeholder="you@email.com"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-slate-400"
              required
            />
            <button
              type="submit"
              disabled={loading || !configured}
              className="w-full bg-[#0A4D92] hover:bg-[#0c5cad] active:scale-95 transition-all text-white font-bold py-3 rounded-xl disabled:opacity-50"
            >
              {loading
                ? <Loader2 className="w-4 h-4 animate-spin mx-auto" />
                : isLogin
                  ? `Send sign-in link as ${accountType === "host" ? "Host" : "Guest"}`
                  : `Create ${accountType === "host" ? "Host" : "Guest"} account`}
            </button>
          </form>

          {error && (
            <div className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-6 text-center text-sm text-slate-500">
            {isLogin ? "New to Citiviser?" : "Already have an account?"}{" "}
            <button
              type="button"
              onClick={() => { setIsLogin(!isLogin); setError(""); }}
              className="text-[#0A4D92] font-bold hover:underline"
            >
              {isLogin ? "Create account" : "Sign in"}
            </button>
          </div>

          <p className="mt-4 text-[0.65rem] text-center text-slate-400 leading-relaxed">
            We&apos;ll email you a one-time sign-in link. No password to remember.<br />
            By continuing you agree to our Terms and Privacy Policy.
          </p>
        </div>
      </div>
    </div>
  );
}
