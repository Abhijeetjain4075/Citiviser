"use client";
import React, { useState } from "react";
import { Mail, MapPin, Send, CheckCircle } from "lucide-react";
import Link from "next/link";

export default function ContactClient() {
  const [form, setForm] = useState({ name: "", email: "", subject: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [submitted,  setSubmitted]  = useState(false);
  const [error,      setError]      = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      setError("Please fill in all required fields.");
      return;
    }
    setSubmitting(true);
    setError("");

    try {
      const res = await fetch("/api/contact", {
        method:  "POST",
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(form),
      });
      if (!res.ok) throw new Error("Server error");
      setSubmitted(true);
    } catch {
      // Explicit fallback: do not claim success — offer mailto as a CTA.
      setError("Could not send via server. Please email us directly at citiviser@gmail.com or try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <main className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle className="w-8 h-8 text-green-500" />
          </div>
          <h2 className="text-2xl font-black text-slate-900 mb-2">Message Sent!</h2>
          <p className="text-slate-500 text-sm leading-relaxed">
            Thanks for reaching out. If you need to follow up, email citiviser@gmail.com. Response times may vary.
          </p>
          <Link href="/venues" className="mt-6 inline-block rounded-xl bg-[#0A4D92] px-6 py-3 text-sm font-black text-white hover:bg-[#083d75]">
            Browse venues
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 pt-16 pb-20">
      <div className="max-w-7xl mx-auto px-4">

        <div className="text-center max-w-2xl mx-auto mb-12">
          <h1 className="text-4xl md:text-5xl font-black text-slate-900 mb-4 tracking-tight">
            We&apos;re here to help.
          </h1>
          {/* FIX: Removed "10% vendor commission" — replaced with accurate zero-commission copy */}
          <p className="text-lg text-slate-600 leading-relaxed">
            Whether you have a question about a booking, need help listing your venue, or want to
            understand how our zero-commission model works — our team is ready to help.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">

          {/* Info cards */}
          <div className="lg:col-span-1 space-y-5">
            <div className="bg-white p-7 rounded-3xl shadow-sm border border-slate-100">
              <div className="w-11 h-11 rounded-2xl bg-blue/10 flex items-center justify-center mb-5">
                <Mail className="w-5 h-5 text-blue" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Email Us</h3>
              <p className="text-slate-500 mb-3 text-sm">For questions about listings, quotes, and support. Response times may vary.</p>
              <a
                href="mailto:citiviser@gmail.com"
                className="text-base font-bold text-ember hover:underline"
              >
                citiviser@gmail.com
              </a>
            </div>

            <div className="bg-white p-7 rounded-3xl shadow-sm border border-slate-100">
              <div className="w-11 h-11 rounded-2xl bg-blue/10 flex items-center justify-center mb-5">
                <MapPin className="w-5 h-5 text-blue" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Based in</h3>
              <p className="text-slate-500 text-sm leading-relaxed">
                Citiviser HQ<br />New Delhi, India
              </p>
            </div>

            <div className="bg-white p-7 rounded-3xl shadow-sm border border-slate-100">
              <div className="w-11 h-11 rounded-2xl bg-green-50 flex items-center justify-center mb-5">
                <span className="text-xl">💰</span>
              </div>
              <h3 className="text-lg font-bold text-slate-900 mb-1">Zero Commission</h3>
              <p className="text-slate-500 text-sm leading-relaxed">
                The current booking flow charges no platform commission. If a separately priced placement or lead service is offered, its price and terms should be shown before you choose it.
              </p>
            </div>
          </div>

          {/* Contact form — FIX: now actually submits */}
          <div className="lg:col-span-2 bg-white p-8 md:p-10 rounded-3xl shadow-sm border border-slate-100">
            <h2 className="text-2xl font-black text-slate-900 mb-7">Send us a message</h2>

            <form className="space-y-5" method="post" onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label htmlFor="contact-name" className="text-sm font-bold text-slate-700">
                    Full Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-name"
                    name="name"
                    autoComplete="name"
                    type="text"
                    required
                    value={form.name}
                    onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue/40 transition-all text-sm"
                    placeholder="Your name"
                    maxLength={100}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="contact-email" className="text-sm font-bold text-slate-700">
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="contact-email"
                    name="email"
                    autoComplete="email"
                    type="email"
                    required
                    maxLength={254}
                    value={form.email}
                    onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue/40 transition-all text-sm"
                    placeholder="your@email.com"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-subject" className="text-sm font-bold text-slate-700">
                  Subject
                </label>
                <select
                  id="contact-subject"
                  name="subject"
                  value={form.subject}
                  onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue/40 transition-all text-sm appearance-none"
                >
                  <option value="">Select a topic</option>
                  <option value="Booking Help">Booking Help</option>
                  <option value="List My Venue">List My Venue</option>
                  <option value="Payment / UTR Issue">Payment / UTR Issue</option>
                  <option value="Partnership Inquiry">Partnership Inquiry</option>
                  <option value="Press / Media">Press / Media</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="contact-message" className="text-sm font-bold text-slate-700">
                  Message <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="contact-message"
                  name="message"
                  required
                  rows={5}
                  value={form.message}
                  onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                  className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue/40 transition-all text-sm resize-none"
                  placeholder="How can we help you?"
                  maxLength={5000}
                />
              </div>

              {error && (
                <p className="text-sm font-semibold text-red-600 bg-red-50 px-4 py-3 rounded-xl">
                  ⚠️ {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full flex items-center justify-center gap-2 py-4 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                {submitting ? "Sending…" : "Send Message"}
              </button>
              <p className="text-xs text-slate-500 leading-relaxed">
                We use the information you submit to respond to your request. See our <Link href="/privacy" className="font-semibold text-blue underline underline-offset-2">Privacy Policy</Link> for details.
              </p>
            </form>
          </div>
        </div>
      </div>
    </main>
  );
}
