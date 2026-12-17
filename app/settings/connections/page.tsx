import type { Metadata } from "next";
import { Suspense } from "react";
import OAuthConnectionsClient from "./OAuthConnectionsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connected applications | Citiviser",
  description: "Review and revoke third-party application access to your Citiviser account.",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
};

export default function ConnectedApplicationsPage() {
  return (
    <Suspense fallback={<ConnectionsLoading />}>
      <OAuthConnectionsClient />
    </Suspense>
  );
}

function ConnectionsLoading() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 flex items-center justify-center">
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0A4D92]" aria-hidden="true" />
        <h1 className="text-lg font-bold text-slate-900">Loading connected applications…</h1>
      </div>
    </main>
  );
}
