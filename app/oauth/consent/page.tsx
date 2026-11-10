import type { Metadata } from "next";
import { Suspense } from "react";
import { isMcpOAuthApprovalEnabled } from "@/lib/oauthConsent";
import OAuthConsentClient from "./OAuthConsentClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Connect Citiviser",
  description: "Review and approve an application requesting access to your Citiviser account.",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
  },
};

type ConsentPageProps = {
  searchParams: Promise<{ authorization_id?: string | string[] }>;
};

export default async function OAuthConsentPage({ searchParams }: ConsentPageProps) {
  const params = await searchParams;
  const authorizationId = typeof params.authorization_id === "string"
    ? params.authorization_id
    : null;

  return (
    <Suspense fallback={<ConsentLoading />}>
      <OAuthConsentClient
        authorizationId={authorizationId}
        approvalEnabled={isMcpOAuthApprovalEnabled(process.env.CITIVISER_MCP_OAUTH_APPROVALS_ENABLED)}
      />
    </Suspense>
  );
}

function ConsentLoading() {
  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-5">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0A4D92]" aria-hidden="true" />
        <h1 className="text-lg font-bold text-slate-900">Loading secure connection…</h1>
        <p className="mt-2 text-sm text-slate-600">Citiviser is preparing the permission review.</p>
      </div>
    </main>
  );
}
