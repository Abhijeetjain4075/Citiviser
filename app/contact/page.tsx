import React from "react";
import { Metadata } from "next";
import { Mail, Phone, MapPin, Clock, Send } from "lucide-react";

export const metadata: Metadata = {
  title: "Contact Citiviser Support | 24/7 Venue Assistance",
  description: "Get in touch with the Citiviser support team. We are available 24/7 to help you with your 0% commission venue bookings, host listings, and UPI payments.",
};

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-slate-50 pt-32 pb-20">
      <div className="max-w-7xl mx-auto px-4">
        
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-16">
          <h1 className="text-4xl md:text-5xl font-black text-slate-900 mb-6 tracking-tight">
            We're here to help.
          </h1>
          <p className="text-lg text-slate-600 leading-relaxed">
            Whether you have a question about a booking, need help listing your venue, or want to understand our 10% vendor commission model, our dedicated team in New Delhi is ready.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 max-w-6xl mx-auto">
          
          {/* Left Side: Contact Info Cards */}
          <div className="lg:col-span-1 space-y-6">
            <div className="bg-white p-8 rounded-3xl shadow-lg shadow-slate-200/50 border border-slate-100">
              <div className="w-12 h-12 rounded-2xl bg-[#0A4D92]/10 flex items-center justify-center mb-6">
                <Mail className="w-6 h-6 text-[#0A4D92]" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Email Us</h3>
              <p className="text-slate-500 mb-4 text-sm">Our team typically replies within 2 hours during business operations.</p>
              <a href="mailto:citiviser@gmail.com" className="text-lg font-bold text-[#F26B21] hover:underline">citiviser@gmail.com</a>
            </div>

            <div className="bg-white p-8 rounded-3xl shadow-lg shadow-slate-200/50 border border-slate-100">
              <div className="w-12 h-12 rounded-2xl bg-[#0A4D92]/10 flex items-center justify-center mb-6">
                <MapPin className="w-6 h-6 text-[#0A4D92]" />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Headquarters</h3>
              <p className="text-slate-500 text-sm leading-relaxed">
                Citiviser Core Operations<br />
                New Delhi, Delhi<br />
                India
              </p>
            </div>
          </div>

          {/* Right Side: Contact Form */}
          <div className="lg:col-span-2 bg-white p-8 md:p-12 rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100">
            <h2 className="text-2xl font-black text-slate-900 mb-8">Send us a message</h2>
            
            <form className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-sm font-bold text-slate-700">Full Name</label>
                  <input type="text" className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]/50 transition-all" placeholder="John Doe" />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-bold text-slate-700">Email Address</label>
                  <input type="email" className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]/50 transition-all" placeholder="john@example.com" />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700">How can we help?</label>
                <select className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]/50 transition-all appearance-none">
                  <option>I need help with a booking</option>
                  <option>I am a host and need assistance</option>
                  <option>Payment or UPI issue</option>
                  <option>Report a Trust & Safety concern</option>
                  <option>Other</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700">Message</label>
                <textarea rows={5} className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#0A4D92]/50 transition-all resize-none" placeholder="Tell us more about your issue..."></textarea>
              </div>

              <button type="button" onClick={() => alert("Form submitted successfully! We will get back to you soon.")} className="w-full md:w-auto px-8 py-4 bg-[#0A4D92] hover:bg-[#083d75] text-white font-black rounded-xl transition-all shadow-lg hover:shadow-xl flex items-center justify-center gap-2">
                <Send className="w-5 h-5" /> Send Message
              </button>
            </form>
          </div>

        </div>
      </div>
    </main>
  );
}

