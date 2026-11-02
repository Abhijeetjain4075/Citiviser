"use client";
import { Suspense, useState } from "react";
import { useAuth }     from "@/components/AuthProvider";
import { submitBlog }  from "@/app/actions/blog";
import LoginModal      from "@/components/LoginModal";
import { CheckCircle, XCircle, Clock3 } from "lucide-react";

const CATEGORIES = [
  "Venue Guide", "Wedding Tips", "Corporate Events",
  "Travel & Stays", "Host Guide", "City Spotlights",
];

export default function WriteBlogClient() {
  const { user }         = useAuth();
  const [open,    setOpen]    = useState(false);
  const [loading, setLoading] = useState(false);
  const [result,  setResult]  = useState<{ approved: boolean; pending?: boolean; slug?: string } | null>(null);
  const [error,   setError]   = useState("");
  const [showLogin, setShowLogin] = useState(false);
  const [form, setForm] = useState({
    title: "", excerpt: "", body: "", category: "Venue Guide", coverImage: "", tags: "",
  });

  const setF = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async () => {
    if (!user) { setShowLogin(true); return; }
    setLoading(true); setError(""); setResult(null);
    const fd = new FormData();
    fd.append("title",       form.title);
    fd.append("excerpt",     form.excerpt);
    fd.append("body",        form.body);
    fd.append("category",    form.category);
    fd.append("coverImage",  form.coverImage);
    fd.append("tags",        form.tags);
    fd.append("authorUid",   user.uid);
    fd.append("authorName",  user.displayName ?? "Anonymous");
    fd.append("authorEmail", user.email ?? "");
    fd.append("authorPhoto", user.photoURL ?? "");
    const res = await submitBlog(fd);
    if (res.success && res.data) setResult(res.data);
    else setError(res.error ?? "Submission failed.");
    setLoading(false);
  };

  return (
    <>
      <Suspense fallback={null}><LoginModal open={showLogin} onClose={() => setShowLogin(false)} /></Suspense>
      <div className="bg-gradient-to-br from-navy to-blue rounded-3xl p-10 text-center">
        <h2 className="font-display font-black text-3xl text-white mb-3">Share Your Knowledge</h2>
        <p className="text-slate-300 mb-6 max-w-xl mx-auto text-sm">Write about venues, events, weddings or travel in India. AI may assist with an initial content review; it cannot verify factual accuracy.</p>

        {!open && !result && (
          <button onClick={() => { if (!user) { setShowLogin(true); } else { setOpen(true); } }}
            className="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-ember to-ember-light text-white font-bold rounded-xl shadow-ember hover:-translate-y-0.5 transition-all">
            ✍️ Write an Article
          </button>
        )}

        {open && !result && (
          <div className="bg-white rounded-2xl p-6 mt-6 text-left space-y-4">
            <h3 className="font-bold text-lg text-slate-900">New Article</h3>

            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Title *</label>
              <input value={form.title} onChange={e => setF("title", e.target.value)}
                placeholder="e.g. Top 10 Farmhouses in Jaipur for Weddings"
                className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Category *</label>
                <select value={form.category} onChange={e => setF("category", e.target.value)}
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue bg-white">
                  {CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Cover Image URL</label>
                <input value={form.coverImage} onChange={e => setF("coverImage", e.target.value)}
                  placeholder="https://..."
                  className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
              </div>
            </div>

            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Short Excerpt *</label>
              <textarea value={form.excerpt} rows={2} onChange={e => setF("excerpt", e.target.value)}
                placeholder="2–3 sentence summary for SEO and blog listing…"
                className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue resize-none" />
            </div>

            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">
                Full Article * <span className="text-slate-400 font-normal normal-case">({form.body.split(/\s+/).filter(Boolean).length} words — min 200)</span>
              </label>
              <textarea value={form.body} rows={10} onChange={e => setF("body", e.target.value)}
                placeholder="Write your full article here…"
                className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-medium outline-none focus:border-blue resize-y" />
            </div>

            <div>
              <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-1.5">Tags (comma-separated)</label>
              <input value={form.tags} onChange={e => setF("tags", e.target.value)}
                placeholder="jaipur, farmhouse, wedding venue"
                className="w-full border-2 border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold outline-none focus:border-blue" />
            </div>

            {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-sm font-semibold text-red-600">⚠️ {error}</div>}

            <div className="flex gap-3 pt-2">
              <button onClick={() => setOpen(false)} className="px-5 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-red-300 transition-all">Cancel</button>
              <button onClick={handleSubmit} disabled={loading}
                className="flex-1 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all disabled:opacity-50">
                {loading ? "🤖 AI is reviewing…" : "Submit for AI Review →"}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div className={`bg-white rounded-2xl p-6 mt-6 text-left border-2 ${result.approved ? "border-green-200" : result.pending ? "border-amber-200" : "border-red-200"}`}>
            <div className="flex items-center gap-3 mb-3">
              {result.approved ? <CheckCircle className="w-7 h-7 text-green-500" /> : result.pending ? <Clock3 className="w-7 h-7 text-amber-500" /> : <XCircle className="w-7 h-7 text-red-500" />}
              <h3 className={`font-bold text-lg ${result.approved ? "text-green-700" : result.pending ? "text-amber-700" : "text-red-700"}`}>
                {result.approved ? "Article Published" : result.pending ? "Queued for Manual Review" : "Article Not Approved"}
              </h3>
            </div>
            <p className="text-sm text-slate-600 mb-4">
              {result.approved
                ? "Your article passed the configured content review and is live. This review does not verify factual accuracy."
                : result.pending
                  ? "Automated review was unavailable. Your article is not public and has been queued for manual review."
                  : "Your article did not pass the configured content review. Please review and resubmit."}
            </p>
            <div className="flex gap-3">
              {result.approved && result.slug && (
                <a href={`/blog/${result.slug}`}
                  className="px-5 py-2.5 bg-green-500 text-white font-bold rounded-xl text-sm hover:-translate-y-0.5 transition-all">
                  Read Article →
                </a>
              )}
              <button onClick={() => { setResult(null); setOpen(true); }}
                className="px-5 py-2.5 border-2 border-slate-200 rounded-xl font-bold text-slate-600 text-sm hover:border-blue transition-all">
                Write Another
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
