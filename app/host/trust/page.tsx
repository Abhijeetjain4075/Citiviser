"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";
import { openVenueTrustCase } from "@/app/actions/venueTrust";
import { ShieldCheck, Loader2, AlertTriangle } from "lucide-react";

type HostVenue = { id: string; propertyName: string; status: string; city?: string | null };

export default function HostTrustPage() {
  const { user, loading: authLoading } = useAuth();
  const [venues, setVenues] = useState<HostVenue[]>([]);
  const [loading, setLoading] = useState(true);
  const [venueId, setVenueId] = useState("");
  const [kind, setKind] = useState<"appeal" | "dispute">("appeal");
  const [summary, setSummary] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (authLoading || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/host/listings", { credentials: "include" });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Could not load your listings.");
        if (!cancelled) {
          const rows = (body.venues ?? []) as HostVenue[];
          setVenues(rows);
          if (rows[0]) setVenueId(rows[0].id);
        }
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load your listings.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user, authLoading]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.set("venueId", venueId);
      form.set("kind", kind);
      form.set("summary", summary);
      const result = await openVenueTrustCase(form);
      if (!result.success) {
        setError(result.error ?? "The case could not be opened.");
        return;
      }
      setSummary("");
      setMessage("Case opened. Citiviser support will review it. Do not upload documents here.");
    } finally {
      setPending(false);
    }
  }

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#0A4D92]" /></div>;
  }
  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-700">
          Sign in to open a trust case about your listing.
        </p>
      </main>
    );
  }
  if (loading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-[#0A4D92]" /></div>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-[#0A4D92]/10 px-3 py-1 text-micro font-black uppercase tracking-widest text-[#0A4D92]">
              <ShieldCheck className="h-3.5 w-3.5" /> Trust centre
            </p>
            <h1 className="mt-3 text-3xl font-black tracking-tight text-slate-900">Trust labels and appeals</h1>
          </div>
          <Link href="/host" className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-100">
            Back to host dashboard
          </Link>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-700">
          <h2 className="text-base font-black text-slate-900">What a label means</h2>
          <p className="mt-2">
            Each public label names one check by Citiviser. Labels are separate: property existence, listing details,
            ownership, representative authority, a visit, photo rights and email confirmation are different facts.
            Citiviser does not verify payments or refunds.
          </p>
          <p className="mt-2">
            A label expires when its recheck date passes. Ownership transfer clears ownership, listing, visit and photo labels
            until a new review. Your account email is not ownership proof.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-black text-slate-900">Open an appeal or dispute</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Use this for a rejected claim, a suspended listing, a disputed label or a person who claims your listing.
            Citiviser support receives a case. Do not paste identity documents, bank details or links.
          </p>

          {venues.length === 0 ? (
            <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              No listing is linked to this account. Open a claim from the host dashboard first.
            </p>
          ) : (
            <form onSubmit={onSubmit} className="mt-4 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Listing
                <select
                  value={venueId}
                  onChange={(event) => setVenueId(event.target.value)}
                  required
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  {venues.map((venue) => (
                    <option key={venue.id} value={venue.id}>
                      {venue.propertyName} · {venue.status}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Case type
                <select
                  value={kind}
                  onChange={(event) => setKind(event.target.value === "dispute" ? "dispute" : "appeal")}
                  className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                >
                  <option value="appeal">Appeal a decision about my listing</option>
                  <option value="dispute">Dispute a label or another claim</option>
                </select>
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Summary (20–500 characters)
                <textarea
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                  required
                  minLength={20}
                  maxLength={500}
                  rows={4}
                  placeholder="What decision do you appeal, and why?"
                  className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"
                />
              </label>
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs font-semibold text-rose-800">{error}</p>}
              {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">{message}</p>}
              <button type="submit" disabled={pending} className="min-h-11 rounded-xl bg-[#0A4D92] px-5 text-sm font-black text-white disabled:opacity-50">
                {pending ? "Opening case…" : "Open case"}
              </button>
              <p className="flex items-start gap-2 text-micro leading-relaxed text-slate-500">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Three cases per hour are allowed. A case never changes ownership or restores a label by itself.
              </p>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}
