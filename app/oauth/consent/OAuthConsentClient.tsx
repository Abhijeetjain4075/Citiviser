"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  describeOAuthScope,
  displayRawOAuthScopeRequest,
  isAllowedMcpOAuthScopeRequest,
  isAllowedOAuthConsentApproval,
  isOAuthRedirectResponseForRegisteredUri,
  isSafeOAuthRedirectUrl,
  parseRequestedOAuthScopes,
  sanitizeOAuthClientName,
} from "@/lib/oauthConsent";

type OAuthClientInfo = {
  name?: unknown;
  client_id?: unknown;
  logo_uri?: unknown;
};

type OAuthAuthorizationDetails = {
  authorization_id?: unknown;
  redirect_url?: unknown;
  client?: OAuthClientInfo;
  redirect_uri?: unknown;
  scope?: unknown;
  user?: {
    id?: unknown;
    email?: unknown;
  };
};

type ConsentState =
  | { status: "loading" }
  | { status: "disabled" }
  | { status: "details"; details: OAuthAuthorizationDetails }
  | { status: "error"; message: string }
  | { status: "redirecting" };

function safeRedirectLabel(value: unknown): string {
  if (typeof value !== "string" || value.length > 4096) return "Not provided";
  try {
    const url = new URL(value);
    if (!url.hostname || url.username || url.password) return "Invalid redirect address";
    return url.origin + url.pathname;
  } catch {
    return "Invalid redirect address";
  }
}

function ConsentCard({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 flex items-center justify-center">
      <section className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
        {children}
      </section>
    </main>
  );
}

export default function OAuthConsentClient({
  authorizationId,
  approvalEnabled,
}: {
  authorizationId: string | null;
  approvalEnabled: boolean;
}) {
  const { user, loading: authLoading, configured, loginGoogle, loginEmail } = useAuth();
  const userId = user?.id ?? null;
  const supabase = useMemo(() => getSupabaseBrowser(), []);
  const [state, setState] = useState<ConsentState>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [emailSent, setEmailSent] = useState(false);

  const consentPath = useMemo(() => {
    if (!authorizationId) return "/oauth/consent";
    const params = new URLSearchParams({ authorization_id: authorizationId });
    return `/oauth/consent?${params.toString()}`;
  }, [authorizationId]);

  useEffect(() => {
    // This is a server-controlled, default-off release gate. Do not even
    // fetch OAuth authorization details until Data API lockdown, exact MCP
    // resource token binding, and S256-only client registration are verified.
    if (!approvalEnabled) {
      setState({ status: "disabled" });
      return;
    }
    if (!authorizationId || authorizationId.length > 128) {
      setState({ status: "error", message: "This authorization request is missing or invalid. Return to the application that opened Citiviser and try again." });
      return;
    }
    if (authLoading || !userId || !supabase) return;
    let cancelled = false;
    setState({ status: "loading" });

    (async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (userError || !userData.user || userData.user.id !== userId) {
        setState({ status: "error", message: "Your Citiviser session could not be verified. Sign in again to review this request." });
        return;
      }

      const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
      if (cancelled) return;
      if (error || !data) {
        setState({ status: "error", message: "This connection request is invalid, expired, or no longer available. Return to the requesting application and reconnect." });
        return;
      }

      const details = data as unknown as OAuthAuthorizationDetails;
      if (!("authorization_id" in details)) {
        const redirectUrl = details.redirect_url;
        if (!isSafeOAuthRedirectUrl(redirectUrl, process.env.NODE_ENV !== "production")) {
          setState({ status: "error", message: "The authorization server returned an invalid client redirect. This connection has been stopped for your safety." });
          return;
        }
        setState({ status: "redirecting" });
        window.location.replace(redirectUrl);
        return;
      }

      if (
        typeof details.user?.id !== "string" ||
        details.user.id !== userId
      ) {
        setState({
          status: "error",
          message: "This authorization request belongs to a different Citiviser account. Sign in with the account that started the connection, then retry.",
        });
        return;
      }

      setState({ status: "details", details });
    })().catch(() => {
      if (!cancelled) {
        setState({ status: "error", message: "Citiviser could not load the authorization details. No access has been approved." });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [approvalEnabled, authorizationId, authLoading, userId, supabase]);

  const requestedScopes = state.status === "details"
    ? parseRequestedOAuthScopes(state.details.scope)
    : [];
  const scopeRequestAllowed = state.status === "details" &&
    isAllowedMcpOAuthScopeRequest(state.details.scope);
  const redirectUriAllowed = state.status === "details" &&
    isSafeOAuthRedirectUrl(
      state.details.redirect_uri,
      process.env.NODE_ENV !== "production",
    );
  const approvalAllowed = state.status === "details" &&
    isAllowedOAuthConsentApproval(
      state.details.scope,
      state.details.redirect_uri,
      process.env.NODE_ENV !== "production",
    );

  async function signInWithGoogle() {
    if (!configured || busy) return;
    setBusy(true);
    try {
      await loginGoogle(consentPath);
    } catch {
      setState({ status: "error", message: "Google sign-in could not be started. Try the email sign-in option instead." });
      setBusy(false);
    }
  }

  async function signInWithEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || busy || !email.trim()) return;
    setBusy(true);
    try {
      await loginEmail(email.trim(), { next: consentPath });
      setEmailSent(true);
      setBusy(false);
    } catch {
      setState({ status: "error", message: "Citiviser could not send a sign-in link. Check the address and try again." });
      setBusy(false);
    }
  }

  async function decide(decision: "approve" | "deny") {
    if (!approvalEnabled || !authorizationId || !supabase || !userId || busy || state.status !== "details") return;
    if (
      decision === "approve" &&
      !isAllowedOAuthConsentApproval(
        state.details.scope,
        state.details.redirect_uri,
        process.env.NODE_ENV !== "production",
      )
    ) {
      setDecisionError("The requested permissions or registered callback are not approved for this MCP connection. No consent decision was submitted. You may deny the request.");
      return;
    }
    const expectedUserId = state.details.user?.id;
    if (typeof expectedUserId !== "string" || expectedUserId !== userId) {
      setState({
        status: "error",
        message: "Your signed-in Citiviser account no longer matches this authorization request. No decision was submitted.",
      });
      return;
    }

    setBusy(true);
    try {
      const { data: currentUser, error: currentUserError } = await supabase.auth.getUser();
      if (currentUserError || currentUser.user?.id !== expectedUserId) {
        setState({
          status: "error",
          message: "Your Citiviser session changed. Sign in again with the account that started this request.",
        });
        setBusy(false);
        return;
      }

      // Supabase Auth 2.118.0 redirects automatically unless this flag is set.
      // Always receive the URL first, validate it, and only then navigate.
      const result = decision === "approve"
        ? await supabase.auth.oauth.approveAuthorization(
          authorizationId,
          { skipBrowserRedirect: true },
        )
        : await supabase.auth.oauth.denyAuthorization(
          authorizationId,
          { skipBrowserRedirect: true },
        );

      if (result.error || !result.data?.redirect_url) {
        setState({ status: "error", message: "Citiviser could not complete your decision. No new access has been granted. Return to the requesting application and try again." });
        setBusy(false);
        return;
      }

      if (
        !isOAuthRedirectResponseForRegisteredUri(
          result.data.redirect_url,
          state.details.redirect_uri,
          process.env.NODE_ENV !== "production",
        )
      ) {
        setState({ status: "error", message: "The authorization server returned a callback that does not match the registered destination shown in this request. Citiviser did not navigate to it. Review Connected Applications from the account that made this decision before retrying." });
        setBusy(false);
        return;
      }

      const { data: finalUser, error: finalUserError } = await supabase.auth.getUser();
      if (finalUserError || finalUser.user?.id !== expectedUserId) {
        setState({
          status: "error",
          message: "Your account changed after Supabase processed the consent decision. Citiviser stopped the redirect; review Connected Applications from the original account and revoke the grant if it was approved.",
        });
        setBusy(false);
        return;
      }

      setState({ status: "redirecting" });
      window.location.assign(result.data.redirect_url);
    } catch {
      setState({ status: "error", message: "Citiviser could not complete this authorization request. No new access has been approved." });
      setBusy(false);
    }
  }

  if (!approvalEnabled) {
    return (
      <ConsentCard>
        <p className="text-xs font-bold uppercase tracking-widest text-amber-700">Connection paused</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900">Citiviser connections are not enabled yet</h1>
        <p role="status" className="mt-3 text-sm leading-6 text-slate-700">
          Citiviser is completing OAuth resource isolation and direct API access controls. No application can be approved from this page, and this page has not fetched or approved the authorization request.
        </p>
        <p className="mt-4 text-sm leading-6 text-slate-600">
          Return to Citiviser. Do not retry this connection until the service announces that connected applications are enabled.
        </p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white">Return to Citiviser</Link>
      </ConsentCard>
    );
  }

  if (authLoading) {
    return (
      <ConsentCard>
        <p className="text-sm font-semibold text-slate-600">Checking your Citiviser session…</p>
      </ConsentCard>
    );
  }

  if (!user) {
    return (
      <ConsentCard>
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-widest text-[#F26B21]">Citiviser secure connection</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900">Sign in to review access</h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            The requesting application cannot access your Citiviser account until you sign in and explicitly approve the connection.
          </p>
        </div>

        {!configured && (
          <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Sign-in is temporarily unavailable on this deployment.
          </p>
        )}

        <button
          type="button"
          onClick={signInWithGoogle}
          disabled={!configured || busy}
          className="w-full rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white disabled:opacity-50"
        >
          {busy ? "Opening secure sign-in…" : "Continue with Google"}
        </button>

        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-slate-200" />
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400">or email link</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={signInWithEmail} className="space-y-3">
          <label htmlFor="oauth-email" className="block text-sm font-semibold text-slate-700">Email address</label>
          <input
            id="oauth-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-900 outline-none focus:border-[#0A4D92]"
            placeholder="you@example.com"
          />
          <button
            type="submit"
            disabled={!configured || busy}
            className="w-full rounded-xl border border-slate-300 px-5 py-3 font-bold text-slate-800 disabled:opacity-50"
          >
            Send secure sign-in link
          </button>
        </form>

        {emailSent && (
          <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
            Check your inbox. The sign-in link will return you to this permission review.
          </p>
        )}
        <p className="mt-6 text-xs leading-5 text-slate-500">
          Signing in does not approve the connection. You will be shown the application and requested permissions before any access is granted.
        </p>
      </ConsentCard>
    );
  }

  if (state.status === "loading" || state.status === "redirecting") {
    return (
      <ConsentCard>
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-[#0A4D92]" aria-hidden="true" />
        <h1 className="mt-5 text-xl font-bold text-slate-900">
          {state.status === "redirecting" ? "Returning to the requesting application…" : "Loading permission details…"}
        </h1>
        <p className="mt-2 text-sm text-slate-600">No new permission is granted until you approve it.</p>
      </ConsentCard>
    );
  }

  if (state.status === "error") {
    return (
      <ConsentCard>
        <p className="text-xs font-bold uppercase tracking-widest text-rose-600">Connection stopped</p>
        <h1 className="mt-2 text-2xl font-black text-slate-900">Unable to review this request</h1>
        <p role="alert" className="mt-3 text-sm leading-6 text-slate-600">{state.message}</p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white">Return to Citiviser</Link>
      </ConsentCard>
    );
  }

  if (state.status !== "details") {
    return (
      <ConsentCard>
        <p role="status" className="text-sm leading-6 text-slate-700">
          Authorization details are not available. No application access has been approved.
        </p>
        <Link href="/" className="mt-6 inline-flex rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white">Return to Citiviser</Link>
      </ConsentCard>
    );
  }

  const clientName = sanitizeOAuthClientName(state.details.client?.name);
  const redirectLabel = safeRedirectLabel(state.details.redirect_uri);

  return (
    <ConsentCard>
      <p className="text-xs font-bold uppercase tracking-widest text-[#F26B21]">Citiviser secure connection</p>
      <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900">Review application access</h1>
      <p className="mt-3 text-sm leading-6 text-slate-600">
        This application is requesting permission to use your Citiviser account. Review the client and permissions before approving.
      </p>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Client-provided application name (unverified)</p>
        <p className="mt-2 break-words text-lg font-bold text-slate-900">{clientName}</p>
        <p className="mt-2 text-xs leading-5 text-amber-800">
          OAuth clients supply their own display name during registration. Citiviser cannot verify that this name belongs to the organization or product it claims to represent. Do not rely on the name alone.
        </p>
        <p className="mt-3 break-all text-xs font-semibold text-slate-600">Registered redirect destination: {redirectLabel}</p>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          Check the exact destination and approve only when you expected this connection. A matching HTTPS callback protects the redirect; it does not prove who operates the client.
        </p>
      </div>

      <section className="mt-6">
        <h2 className="text-sm font-bold text-slate-900">Permissions requested</h2>
        {requestedScopes.length > 0 ? (
          <ul className="mt-3 space-y-3">
            {requestedScopes.map((scope) => (
              <li key={scope} className="rounded-xl border border-slate-200 p-4">
                <p className="text-sm font-bold text-slate-900">{scope}</p>
                <p className="mt-1 text-sm leading-5 text-slate-600">{describeOAuthScope(scope)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            No recognized permissions were provided. Do not approve this request until its scope is clarified.
          </p>
        )}
      </section>

      <section className="mt-6 rounded-2xl border border-blue-100 bg-blue-50 p-5">
        <h2 className="text-sm font-bold text-slate-900">What this Citiviser connection can do</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-5 text-slate-700">
          <li>Search published, verified, host-owned venues and stays; read listing details and up to three validated listing photos.</li>
          <li>Check an event-date booking-record snapshot. This is not a real-time calendar or a guarantee of availability.</li>
          <li>As a guest, read and create your own inquiries, view your bookings, update preferences, read notifications, retrieve UPI instructions for your own live quote, submit a UTR after paying the host directly, and cancel eligible bookings.</li>
          <li>As a verified host, read only your own listings, inquiries and bookings; view guest contact details and UTR references; submit quotes; and confirm or reject submitted UTRs after checking your bank statement.</li>
        </ul>
        <p className="mt-3 text-sm font-bold text-slate-800">
          This connection does not collect or transfer money, verify bank payments, issue refunds, create or edit host listings, approve venue claims or transfer ownership, upload photos, or manage host calendar blocks. A legal owner may submit a request-only venue claim for independent administrator review. Stay date-range availability is not supported.
        </p>
      </section>
      <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
        <p className="text-sm font-bold text-amber-950">Important account-permission notice</p>
        <p className="mt-2 text-sm leading-5 text-amber-900">
          These OAuth scopes describe identity information; Citiviser enforces the allowed actions, account role and record ownership on the server for every tool call. Approve only applications you trust. You can review and revoke this connection later from Connected applications.
        </p>
      </div>

      {state.status === "details" && !redirectUriAllowed && (
        <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          The registered callback is not a safe HTTPS destination. Approval is disabled; you may deny this request. No consent decision has been submitted.
        </p>
      )}
      {decisionError && (
        <p role="alert" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {decisionError}
        </p>
      )}
      {state.status === "details" && !scopeRequestAllowed && (
        <p role="alert" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          The requested permission list is missing a required scope, malformed, too large, or includes permissions outside this MCP connection&apos;s advertised scopes. The required scopes are openid and offline_access; the optional identity scopes email and profile are accepted only when requested and explicitly shown above. The phone scope is not accepted. These identity scopes do not independently grant the business capabilities listed in this review; the MCP server enforces authorization at every operation.
        </p>
      )}
      {state.status === "details" && !scopeRequestAllowed && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-amber-900">
            Original permission request (approval blocked)
          </h2>
          <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs leading-5 text-amber-950">
            {displayRawOAuthScopeRequest(state.details.scope)}
          </pre>
        </div>
      )}
      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => decide("deny")}
          disabled={busy}
          className="rounded-xl border border-slate-300 px-5 py-3 font-bold text-slate-800 disabled:opacity-50"
        >
          {busy ? "Processing…" : "Deny access"}
        </button>
        <button
          type="button"
          onClick={() => decide("approve")}
          disabled={busy || !approvalAllowed}
          className="rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white disabled:opacity-50"
        >
          {busy ? "Processing…" : "Approve connection"}
        </button>
      </div>
      <Link href="/settings/connections" className="mt-5 inline-flex text-sm font-semibold text-[#0A4D92] underline underline-offset-4">Manage connected applications</Link>
      <p className="mt-5 text-xs leading-5 text-slate-500">
        You can deny this request. Do not approve if you do not recognize the application or disagree with the permissions. After connecting, you can review and revoke this application&apos;s access from Citiviser&apos;s Connected applications page.
      </p>
    </ConsentCard>
  );
}
