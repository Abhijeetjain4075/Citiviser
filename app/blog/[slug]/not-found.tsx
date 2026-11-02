import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Article Not Found | Citiviser Journal",
  robots: { index: false, follow: true },
};

export default function BlogArticleNotFound() {
  return (
    <main className="min-h-[70vh] flex items-center justify-center px-5 py-16 bg-white">
      <div className="max-w-xl text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#0A4D92] mb-3">Citiviser Journal</p>
        <h1 className="text-3xl font-black text-slate-900 mb-4">Article not found</h1>
        <p className="text-slate-600 leading-relaxed mb-8">
          This article is unavailable or may have been removed. Browse the latest published guides instead.
        </p>
        <Link href="/blog" className="inline-flex items-center rounded-xl bg-[#0A4D92] px-6 py-3 font-bold text-white">
          Browse the journal
        </Link>
      </div>
    </main>
  );
}
