"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { sanitizeOAuthClientName } from "@/lib/oauthConsent";

type OAuthGrant = {
  id: string;
  client_id: string;
  client_name: string;
  scopes: string[];
  created_at: string;
  updated_at?: string;
};

function asGrant(value: unknown): OAuthGrant | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.client_id !== "string" || !row.client_id.trim()) return null;
  const scopes = Array.isArray(row.scopes)
    ? row.scopes.filter((scope): scope is string => typeof scope === "string").slice(0, 32)
    : [];
  return {
    id: typeof row.id === "string" ? row.id : row.client_id,
    client_id: row.client_id,
    client_name: typeof row.client_name === "string" && row.client_name.trim()
      ? sanitizeOAuthClientName(row.client_name)
      : "Unknown application",
    scopes,
    created_at: typeof row.created_at === "string" ? row.created_at : "",
    updated_at: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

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
  const { user, loading: authLoading, configured, loginGoogle, loginEmail } = useAuth();
  const userId = user?.id ?? null;
  const userEmail = user?.email ?? null;
  const supabase = useMemo(() => getSupabaseBrowser(), []);
  const [grantLoad, setGrantLoad] = useState<{
    userId: string | null;
    status: "idle" | "loading" | "loaded" | "error";
    grants: OAuthGrant[];
    error: string | null;
  }>({ userId: null, status: "idle", grants: [], error: null });
  const grantRequestVersion = useRef(0);
  const [busyClientId, setBusyClientId] = useState<string | null>(null);
  const [confirmClientId, setConfirmClientId] = useState<string | null>(null);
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

      const { data, error: grantsError } = await supabase.auth.oauth.getUserGrants();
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

      const rows = Array.isArray(data)
        ? data
        : data && typeof data === "object" &&
            Array.isArray((data as { grants?: unknown }).grants)
        ? (data as { grants: unknown[] }).grants
        : [];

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

  async function revoke(clientId: string) {
    const requestUserId = userId;
    if (!supabase || !requestUserId || busyClientId) return;
    setBusyClientId(clientId);
    setError(null);
    try {
      const before = await supabase.auth.getUser();
      if (before.error || before.data.user?.id !== requestUserId) {
        throw new Error("The signed-in Citiviser account changed.");
      }

      const { error: revokeError } = await supabase.auth.oauth.revokeGrant(clientId);
      if (revokeError) throw revokeError;

      const after = await supabase.auth.getUser();
      if (after.error || after.data.user?.id !== requestUserId) {
        setConfirmClientId(null);
        return;
      }

      setConfirmClientId(null);
      await loadGrants();
    } catch {
      setError("Citiviser could not revoke this connection. Please retry; the previous authorization may still be active.");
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
          Review third-party applications that have permission to access your Citiviser account. Revoking an application invalidates its active OAuth sessions and refresh tokens.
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
                        {confirmClientId === grant.client_id ? (
                          <div className="space-y-2">
                            <p className="max-w-52 text-xs leading-5 text-rose-700">Revoke this application&apos;s access? Its refresh tokens and active sessions will be invalidated.</p>
                            <div className="flex gap-2 sm:justify-end">
                              <button type="button" onClick={() => setConfirmClientId(null)} disabled={busyClientId !== null} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Keep</button>
                              <button type="button" onClick={() => void revoke(grant.client_id)} disabled={busyClientId !== null} className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">
                                {busyClientId === grant.client_id ? "Revoking…" : "Confirm revoke"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmClientId(grant.client_id)} disabled={busyClientId !== null} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Revoke access</button>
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
