"use client";
import { useState }  from "react";
import Image         from "next/image";
import { useAuth }   from "@/components/AuthProvider";
import { X }         from "lucide-react";

interface Props { open: boolean; onClose: () => void; }

export default function LoginModal({ open, onClose }: Props) {
  const { loginGoogle } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState("");

  if (!open) return null;

  const handleLogin = async () => {
    setLoading(true); setError("");
    try {
      await loginGoogle();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Sign-in failed. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[900] bg-navy/70 backdrop-blur-md flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="bg-white rounded-[28px] p-8 w-full max-w-sm shadow-[0_32px_80px_rgba(7,54,92,.28)] animate-fade-up">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="font-display font-black text-xl text-slate-900">Sign in</h2>
            <p className="text-sm text-slate-500 mt-0.5">Book venues, save wishlist, track bookings</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center hover:bg-slate-200 transition-all">
            <X className="w-4 h-4" />
          </button>
        </div>

        <button onClick={handleLogin} disabled={loading}
          className="w-full flex items-center justify-center gap-3 px-4 py-4 bg-white border-2 border-slate-200 rounded-2xl font-bold text-slate-800 hover:border-blue hover:bg-blue-soft transition-all disabled:opacity-50">
          <Image
            src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
            width={20} height={20} alt="Google" unoptimized
          />
          {loading ? "Signing in…" : "Continue with Google"}
        </button>

        {error && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">
            ⚠️ {error}
          </div>
        )}

        <p className="text-center text-xs text-slate-400 mt-4">
          By signing in you agree to our{" "}
          <a href="/terms" className="text-blue hover:underline">Terms</a> &{" "}
          <a href="/privacy" className="text-blue hover:underline">Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}

