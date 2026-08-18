// app/auth/check-email/page.tsx
//
// Confirmation page shown after the user submits their email in
// LoginModal. The Supabase magic-link flow sends a one-time link
// to that email; this page explains what to do next.

import { Mail, CheckCircle, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import CheckEmailClient from "./CheckEmailClient";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Check your inbox — Citiviser",
  description: "We've sent you a one-time sign-in link.",
};

export default function CheckEmailPage() {
  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-xl p-10 text-center">
        <div className="w-16 h-16 mx-auto rounded-full bg-blue/10 flex items-center justify-center mb-6">
          <Mail className="w-8 h-8 text-blue" />
        </div>
        <h1 className="text-2xl font-black text-slate-900 tracking-tight mb-2">
          Check your inbox
        </h1>
        <p className="text-slate-500 text-sm font-medium mb-6">
          We sent you a one-time sign-in link. Click it to access Citiviser.
        </p>
        <Suspense fallback={null}>
          <CheckEmailClient />
        </Suspense>
        <ul className="text-left text-sm text-slate-600 space-y-2 mb-6 bg-slate-50 rounded-2xl p-5 border border-slate-100">
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
            <span>Link expires in 1 hour</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
            <span>Check your spam folder if it doesn&apos;t arrive in 2 minutes</span>
          </li>
          <li className="flex items-start gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-500 flex-shrink-0 mt-0.5" />
            <span>You can close this tab — we&apos;ll be here when you return</span>
          </li>
        </ul>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>
      </div>
    </main>
  );
}
