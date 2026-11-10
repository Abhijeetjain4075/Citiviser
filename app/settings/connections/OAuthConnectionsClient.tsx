"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import {
  normalizeOAuthGrant,
  revokeOAuthGrantWithAccessToken,
  type OAuthGrantView,
} from "@/lib/oauthConsent";

type OAuthGrant = OAuthGrantView;

const asGrant = normalizeOAuthGrant;

function displayDate(value: string): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function OAuthConnectionsClient() {
  const {
    user,
    session: authSession,
    loading: authLoading,
    configured,
    loginGoogle,
    loginEmail,
  } = useAuth();
  const userId = user?.id ?? null;
  const userEmail = user?.email ?? null;
  const supabase = useMemo(() => getSupabaseBrowser(), []);
  // A fresh opaque key tracks auth-session object changes without copying
  // access or refresh tokens into UI confirmation state.
  const authSessionKey = useMemo(() => ({}), [authSession]);
  const [grantLoad, setGrantLoad] = useState<{
    userId: string | null;
    status: "idle" | "loading" | "loaded" | "error";
    grants: OAuthGrant[];
    error: string | null;
  }>({ userId: null, status: "idle", grants: [], error: null });
  const grantRequestVersion = useRef(0);
  const [busyClientId, setBusyClientId] = useState<string | null>(null);
  const [confirmGrant, setConfirmGrant] = useState<{
    userId: string;
    clientId: string;
    sessionKey: object;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [emailSent, setEmailSent] = useState(false);

  const loadGrants = useCallback(async () => {
    const requestUserId = userId;
    const requestVersion = ++grantRequestVersion.current;

    if (!supabase || !requestUserId) {
      setGrantLoad({
        userId: requestUserId,
        status: "idle",
        grants: [],
        error: null,
      });
      return;
    }

    setGrantLoad({
      userId: requestUserId,
      status: "loading",
      grants: [],
      error: null,
    });

    try {
      const before = await supabase.auth.getUser();
      if (before.error || before.data.user?.id !== requestUserId) {
        if (requestVersion === grantRequestVersion.current) {
          setGrantLoad({
            userId: requestUserId,
            status: "error",
            grants: [],
            error: "Your Citiviser session changed. Sign in again to review connected applications.",
          });
        }
        return;
      }

      const { data, error: grantsError } = await supabase.auth.oauth.listGrants();
      if (grantsError) throw grantsError;

      const after = await supabase.auth.getUser();
      if (requestVersion !== grantRequestVersion.current) return;
      if (after.error || after.data.user?.id !== requestUserId) {
        setGrantLoad({
          userId: requestUserId,
          status: "error",
          grants: [],
          error: "Your Citiviser session changed. Sign in again to review connected applications.",
        });
        return;
      }

      const rows = Array.isArray(data) ? data : [];

      setGrantLoad({
        userId: requestUserId,
        status: "loaded",
        grants: rows.map(asGrant).filter((grant): grant is OAuthGrant =>
          grant !== null
        ),
        error: null,
      });
    } catch {
      if (requestVersion === grantRequestVersion.current) {
        setGrantLoad({
          userId: requestUserId,
          status: "error",
          grants: [],
          error:
            "Citiviser could not load your connected applications. Please try again.",
        });
      }
    }
  }, [supabase, userId]);

  useEffect(() => {
    void loadGrants();
    return () => {
      grantRequestVersion.current += 1;
    };
  }, [loadGrants]);

  const currentGrantLoad = grantLoad.userId === userId
    ? grantLoad
    : {
      userId,
      status: userId ? "loading" as const : "idle" as const,
      grants: [],
      error: null,
    };
  const grants = currentGrantLoad.grants;
  const loading = authLoading ||
    currentGrantLoad.status === "loading" ||
    (Boolean(userId) && currentGrantLoad.status === "idle");
  const visibleError = currentGrantLoad.error ?? error;

  async function revoke(
    clientId: string,
    confirmedUserId: string,
    confirmedSessionKey: object,
  ) {
    const requestUserId = confirmedUserId;
    if (
      !supabase ||
      !requestUserId ||
      userId !== requestUserId ||
      !authSession ||
      authSessionKey !== confirmedSessionKey ||
      busyClientId ||
      !confirmGrant ||
      confirmGrant.userId !== requestUserId ||
      confirmGrant.clientId !== clientId ||
      confirmGrant.sessionKey !== authSessionKey
    ) return;

    setBusyClientId(clientId);
    setError(null);
    try {
      // Supabase Auth 2.118.0 revokeGrant() resolves the current session
      // inside its own callback. A different browser tab can switch the
      // shared session after getUser() but before the DELETE. Capture and
      // verify the exact bearer token, then send the documented Auth request
      // with that immutable token to bind the revoke to this account.
      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();
      const session = sessionData.session;
      if (
        sessionError ||
        !session ||
        session.user.id !== requestUserId
      ) {
        throw new Error("The signed-in Citiviser account changed.");
      }

      const { data: verifiedUser, error: verifyError } =
        await supabase.auth.getUser(session.access_token);
      if (verifyError || verifiedUser.user?.id !== requestUserId) {
        throw new Error("The confirming Citiviser account could not be verified.");
      }

      await revokeOAuthGrantWithAccessToken(
        session.access_token,
        clientId,
      );

      // The DELETE succeeded for the captured user. If the shared session
      // changes or verification fails, do not display stale connected grants.
      const after = await supabase.auth.getUser();
      if (after.error || after.data.user?.id !== requestUserId) {
        setConfirmGrant(null);
        setGrantLoad({
          userId: requestUserId,
          status: "error",
          grants: [],
          error: "Access was revoked for the confirming account, but Citiviser could not refresh this view after the session changed. Reload to view the current account's connections.",
        });
        setError("The revocation succeeded for the confirming account. Your active Citiviser account changed or could not be verified; reload this page to view its connected applications.");
        return;
      }

      setConfirmGrant(null);
      await loadGrants();
    } catch {
      setError("Citiviser could not revoke this connection. The previous authorization may still be active; refresh the list and retry.");
    } finally {
      setBusyClientId(null);
    }
  }

  async function signInGoogle() {
    if (!configured || busyClientId) return;
    setBusyClientId("sign-in");
    try {
      await loginGoogle("/settings/connections");
    } catch {
      setError("Google sign-in could not be started. Try the email sign-in option.");
      setBusyClientId(null);
    }
  }

  async function signInEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!configured || busyClientId || !email.trim()) return;
    setBusyClientId("sign-in");
    try {
      await loginEmail(email.trim(), { next: "/settings/connections" });
      setEmailSent(true);
    } catch {
      setError("Citiviser could not send a sign-in link. Check the email address and retry.");
    } finally {
      setBusyClientId(null);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <section className="mx-auto w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <p className="text-xs font-bold uppercase tracking-widest text-[#F26B21]">Account security</p>
        <h1 className="mt-2 text-2xl font-black tracking-tight text-slate-900">Connected applications</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Review third-party applications that have permission to access your Citiviser account. Revoking removes the grant&apos;s active sessions and refresh tokens. A previously issued access-token JWT may remain usable until its expiry, so revocation is not necessarily instantaneous for already-issued tokens.
        </p>

        {authLoading ? (
          <p className="mt-8 text-sm text-slate-600">Checking your Citiviser session…</p>
        ) : !user ? (
          <div className="mt-8 rounded-2xl border border-slate-200 p-5">
            <h2 className="font-bold text-slate-900">Sign in to manage access</h2>
            <p className="mt-2 text-sm text-slate-600">Only the account owner can view and revoke its connected applications.</p>
            <button type="button" onClick={signInGoogle} disabled={!configured || busyClientId !== null} className="mt-5 w-full rounded-xl bg-[#0A4D92] px-5 py-3 font-bold text-white disabled:opacity-50">
              Continue with Google
            </button>
            <form onSubmit={signInEmail} className="mt-4 space-y-3">
              <label htmlFor="connections-email" className="block text-sm font-semibold text-slate-700">Or sign in with an email link</label>
              <input id="connections-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm" />
              <button type="submit" disabled={!configured || busyClientId !== null} className="w-full rounded-xl border border-slate-300 px-5 py-3 font-bold text-slate-800 disabled:opacity-50">Send sign-in link</button>
            </form>
            {emailSent && <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Check your inbox. The link will return you here.</p>}
          </div>
        ) : (
          <div className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900">Signed in as {userEmail ?? "your Citiviser account"}</p>
                <p className="mt-1 text-xs text-slate-500">Only grants issued to this account are shown.</p>
              </div>
              <button type="button" onClick={() => void loadGrants()} disabled={loading || busyClientId !== null} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Refresh</button>
            </div>

            {loading ? (
              <p className="mt-8 text-sm text-slate-600">Loading authorization grants…</p>
            ) : grants.length === 0 ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center">
                <h2 className="font-bold text-slate-900">No connected applications</h2>
                <p className="mt-2 text-sm text-slate-600">Applications you explicitly approve will appear here.</p>
              </div>
            ) : (
              <ul className="mt-6 space-y-4">
                {grants.map((grant) => (
                  <li key={grant.id} className="rounded-2xl border border-slate-200 p-5">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <h2 className="break-words font-bold text-slate-900">{grant.client_name}</h2>
                        <p className="mt-1 break-all text-xs text-slate-500">Client ID: {grant.client_id}</p>
                        <p className="mt-2 text-xs text-slate-500">Authorized: {displayDate(grant.created_at)}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {grant.scopes.map((scope) => (
                            <span key={scope} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{scope}</span>
                          ))}
                        </div>
                      </div>
                      <div className="shrink-0 sm:text-right">
                        {confirmGrant?.userId === userId &&
                        confirmGrant.clientId === grant.client_id &&
                        confirmGrant.sessionKey === authSessionKey ? (
                          <div className="space-y-2">
                            <p className="max-w-52 text-xs leading-5 text-rose-700">Revoke this application&apos;s grant? Refresh tokens and Auth sessions are removed, but an access-token JWT already issued may remain valid until its expiry.</p>
                            <div className="flex gap-2 sm:justify-end">
                              <button type="button" onClick={() => setConfirmGrant(null)} disabled={busyClientId !== null} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Keep</button>
                              <button
                                type="button"
                                onClick={() => void revoke(
                                  grant.client_id,
                                  confirmGrant.userId,
                                  confirmGrant.sessionKey,
                                )}
                                disabled={busyClientId !== null}
                                className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                              >
                                {busyClientId === grant.client_id ? "Revoking…" : "Confirm revoke"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button type="button" onClick={() => userId && setConfirmGrant({
                            userId,
                            clientId: grant.client_id,
                            sessionKey: authSessionKey,
                          })} disabled={busyClientId !== null || !authSession} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Revoke access</button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {visibleError && <p role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{visibleError}</p>}
        <p className="mt-8 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500">
          Citiviser never displays access tokens or refresh tokens here. Revoke only applications you no longer trust or use.
        </p>
      </section>
    </main>
  );
}
