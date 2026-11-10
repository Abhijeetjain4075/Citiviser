"use client";

import { useState } from "react";

type VenueProfile = {
  id: string;
  listingType: "Venue" | "Stay";
  ownerName?: string | null;
  ownerPhone?: string | null;
  hostUpiId?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  price?: string | number | null;
  priceUnit?: string | null;
  description?: string | null;
  status?: string;
  verified?: boolean;
};

type SavedVenuePatch = {
  status: string;
  verified: boolean;
  publicationReviewRequired: boolean;
};

export default function ListingDetailsForm({
  venue,
  onSaved,
}: {
  venue: VenueProfile;
  onSaved: (venueId: string, patch: SavedVenuePatch & Record<string, unknown>) => void;
}) {
  const [values, setValues] = useState({
    ownerName: venue.ownerName ?? "",
    ownerPhone: venue.ownerPhone ?? "",
    hostUpiId: venue.hostUpiId ?? "",
    address: venue.address ?? "",
    city: venue.city ?? "",
    state: venue.state ?? "",
    pincode: venue.pincode ?? "",
    price: String(venue.price ?? ""),
    priceUnit: venue.priceUnit ?? "",
    description: venue.description ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const set = (key: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const allowedUnits = venue.listingType === "Stay"
    ? [{ value: "per_night", label: "Per night" }, { value: "per_month", label: "Per month" }]
    : [
        { value: "per_event", label: "Per event" },
        { value: "per_day", label: "Per day" },
        { value: "per_hour", label: "Per hour" },
        { value: "per_person", label: "Per person" },
      ];

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/host/listings", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: venue.id,
          ownerName: values.ownerName,
          ownerPhone: values.ownerPhone,
          hostUpiId: values.hostUpiId,
          address: values.address,
          city: values.city,
          state: values.state,
          pincode: values.pincode,
          price: Number(values.price),
          priceUnit: values.priceUnit,
          description: values.description,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(typeof body.error === "string" ? body.error : "Unable to update this listing.");
      }
      const update = {
        ...values,
        price: Number(values.price),
        status: body.status,
        verified: body.verified,
        publicationReviewRequired: body.publicationReviewRequired,
      };
      onSaved(venue.id, update);
      setSuccess(body.publicationReviewRequired
        ? "Details saved. This listing is pending a fresh administrator review before it can appear publicly."
        : "Listing details saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Listing update failed.");
    } finally {
      setSaving(false);
    }
  }

  const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#0A4D92] focus:ring-2 focus:ring-blue-100";
  const labelClass = "mb-1 block text-xs font-bold text-slate-600";

  return (
    <details className="mt-5 rounded-xl border border-slate-200 bg-slate-50">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-bold text-[#0A4D92]">
        Edit listing details and host payment routing
      </summary>
      <form onSubmit={submit} className="grid gap-4 border-t border-slate-200 p-4">
        <p className="text-xs leading-relaxed text-slate-600">
          Only this account's listing details can be changed. Ownership, verification and publication status are controlled separately by Citiviser. Editing a reviewed listing sends it back for a new review.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label><span className={labelClass}>Authorized host name</span><input className={inputClass} required minLength={2} maxLength={120} value={values.ownerName} onChange={(e) => set("ownerName", e.target.value)} /></label>
          <label><span className={labelClass}>Host contact phone</span><input className={inputClass} required inputMode="tel" autoComplete="tel" value={values.ownerPhone} onChange={(e) => set("ownerPhone", e.target.value)} /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Host direct UPI ID</span><input className={inputClass} required autoComplete="off" value={values.hostUpiId} onChange={(e) => set("hostUpiId", e.target.value)} placeholder="name@bank" /></label>
          <label className="sm:col-span-2"><span className={labelClass}>Full property address</span><input className={inputClass} required minLength={5} maxLength={300} value={values.address} onChange={(e) => set("address", e.target.value)} /></label>
          <label><span className={labelClass}>City</span><input className={inputClass} required value={values.city} onChange={(e) => set("city", e.target.value)} /></label>
          <label><span className={labelClass}>State</span><input className={inputClass} required value={values.state} onChange={(e) => set("state", e.target.value)} /></label>
          <label><span className={labelClass}>PIN code</span><input className={inputClass} required inputMode="numeric" maxLength={6} value={values.pincode} onChange={(e) => set("pincode", e.target.value.replace(/\D/g, "").slice(0, 6))} /></label>
          <label><span className={labelClass}>Indicative price (₹)</span><input className={inputClass} type="number" required min={500} max={100000000} value={values.price} onChange={(e) => set("price", e.target.value)} /></label>
          <label><span className={labelClass}>Explicit price unit</span><select className={inputClass} required value={values.priceUnit} onChange={(e) => set("priceUnit", e.target.value)}><option value="">Select price unit</option>{allowedUnits.map((unit) => <option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label>
        </div>
        <label><span className={labelClass}>Property description</span><textarea className={inputClass} required minLength={20} maxLength={4000} rows={4} value={values.description} onChange={(e) => set("description", e.target.value)} /></label>
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {success && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-slate-500">Current status: {venue.status ?? "unknown"}{venue.verified ? " · reviewed" : " · not reviewed"}</span>
          <button type="submit" disabled={saving} className="rounded-lg bg-[#0A4D92] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {saving ? "Saving…" : "Save listing details"}
          </button>
        </div>
      </form>
    </details>
  );
}
