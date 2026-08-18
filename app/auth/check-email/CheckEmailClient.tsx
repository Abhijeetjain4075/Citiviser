"use client";
//
// app/auth/check-email/CheckEmailClient.tsx
//
// Reads the email from the URL (?email=...) so the page can show
// "We've sent a link to **you@email.com**" for confirmation. Pure
// client component so we can use useSearchParams inside a
// Suspense boundary (Next.js 15 requirement).

import { useSearchParams } from "next/navigation";

export default function CheckEmailClient() {
  const sp = useSearchParams();
  const email = sp.get("email");
  if (!email) return null;
  return (
    <p className="text-sm font-bold text-slate-700 bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 mb-6">
      We sent a link to <span className="text-blue">{email}</span>
    </p>
  );
}
