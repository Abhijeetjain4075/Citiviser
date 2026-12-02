"use client";
//
// components/LoginModal.tsx — Login / sign-up modal
//
// Migrated from Firebase Auth to Supabase Auth. The AuthProvider
// (context) owns the Supabase client + session; this modal calls
// loginGoogle() / loginEmail() from the context instead of
// importing the Firebase SDK directly.
//
// The selected journey controls the post-auth destination. Platform roles
// remain server-authorized and cannot be elevated by the client.

import { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { X, AlertCircle, Loader2, Building2, User } from "lucide-react";
import { useEscapeKey } from "@/hooks/useEscapeKey";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  forceType?: "guest" | "host";
}

export default function LoginModal({ open, onClose, forceType }: LoginModalProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Standard dialog a11y: Escape closes the modal.
  useEscapeKey(open, onClose);

  const { configured, loginGoogle, loginEmail, user, loading: authLoading } = useAuth();

  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const defaultType = forceType || (searchParams.get("type") === "host" ? "host" : "guest");
  const [accountType, setAccountType] = useState<"guest" | "host">(defaultType);
  const [form, setForm] = useState({ name: "", email: "" });
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setForm({ name: "", email: "" });
      setError("");
      setLoading(false);
    } else {
      setAccountType(defaultType);
      // Move focus into the dialog for keyboard/screen-reader users.
      const id = window.setTimeout(() => firstFieldRef.current?.focus({ preventScroll: true }), 60);
      return () => window.clearTimeout(id);
    }
  }, [open, defaultType]);

  // A stale component may request the modal while the OAuth session is
  // still hydrating. Never render login UI during that state, and never show
  // a login form over an already-authenticated user.
  if (!open || authLoading || user) return null;

  const postAuthPath = accountType === "host" ? "/host" : "/";

  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const root = (e.currentTarget as HTMLElement).closest('[role="dialog"]');
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input, select, textarea, a[href]'
    )].filter((el) => el.offsetParent !== null);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  // ── AUTH HANDLERS ────────────────────────────────────────────────────────
  const handleGoogleAuth = async () => {
    if (!configured) {
      setError("Sign-in is currently unavailable. Supabase is not configured on this deployment. Please use email and password.");
      return;
    }
    setLoading(true); setError("");
    try {
      await loginGoogle(postAuthPath);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (/missing initial state|web-storage-unsupported/i.test(msg)) {
        setError("Google Sign-In couldn't complete — this can happen due to your browser's privacy settings. Please use the email sign-in link below instead.");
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
    if (!isLogin && !form.name.trim()) {
      setError("Please enter your name.");
      return;
    }

    setLoading(true); setError("");
    try {
      await loginEmail(form.email, {
        name: isLogin ? undefined : form.name.trim(),
        next: postAuthPath,
      });
      onClose();
      router.push(`/auth/check-email?email=${encodeURIComponent(form.email)}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send sign-in link. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[900] bg-[#0b1120]/80 backdrop-blur-md flex items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="login-modal-title" onKeyDown={trapTab} className="bg-white rounded-[2rem] w-full max-w-md overflow-hidden shadow-2xl animate-fade-in relative border border-slate-200">
        <button type="button" aria-label="Close sign-in" onClick={onClose} className="absolute top-4 right-4 w-8 h-8 bg-slate-50 hover:bg-slate-100 rounded-full flex items-center justify-center transition-colors">
          <X className="w-4 h-4 text-slate-500" />
        </button>

        <div className="p-8">
          <h2 id="login-modal-title" className="font-display text-2xl font-black text-slate-900 tracking-tight mb-2">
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

          <p className="mb-2 text-center text-[11px] font-bold text-slate-400">Choose where to go after sign-in — listing a venue promotes you to host.</p>
          <div className="flex p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              aria-pressed={accountType === "guest"}
              onClick={() => { setAccountType("guest"); setError(""); }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-bold rounded-lg transition-all ${accountType === "guest" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
            >
              <User className="w-4 h-4" /> Guest
            </button>
            <button
              type="button"
              aria-pressed={accountType === "host"}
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
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.3-2.3H12v4.3h6.5c-.1 1.1-.8 2.7-2.4 3.8l-.1.1 3.5 2.7.2.1c2.2-2 3.8-5 3.8-8.7z"/>
              <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.8-2.9c-1 .7-2.4 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5l-.1.1-3.7 2.9v.1C3.5 21.5 7.4 24 12 24z"/>
              <path fill="#FBBC05" d="M5.2 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.7.4-2.4l-.1-.1-3.6-2.8-.1.1C.5 8.6 0 10.2 0 12s.5 3.4 1.4 4.9l3.8-2.5z"/>
              <path fill="#EA4335" d="M12 4.6c1.8 0 3 .8 3.7 1.4l3.3-3.2C17.1 1.1 14.9 0 12 0 7.4 0 3.5 2.5 1.5 6.2l3.7 2.9c1-2.9 3.7-4.5 6.8-4.5z"/>
            </svg>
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
                aria-label="Full name"
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium focus:outline-none focus:border-slate-400"
                required={!isLogin}
              />
            )}
            <input
              ref={firstFieldRef}
              type="email"
              placeholder="you@email.com"
              aria-label="Email address"
              autoComplete="email"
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
            <div role="alert" className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs font-medium flex items-start gap-2">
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
            By continuing you agree to our <Link href="/terms" className="underline hover:text-slate-600">Terms</Link> and <Link href="/privacy" className="underline hover:text-slate-600">Privacy Policy</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}
