import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-[70vh] flex items-center justify-center">
      <div className="text-center max-w-md px-4">
        <div className="font-display font-black text-8xl text-slate-200 mb-4">404</div>
        <h1 className="font-display font-black text-2xl text-slate-900 mb-3">Page not found</h1>
        <p className="text-slate-500 text-sm mb-8 leading-relaxed">
          The page you&apos;re looking for doesn&apos;t exist or may have been moved.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link href="/"
            className="px-6 py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all">
            Go Home
          </Link>
          <Link href="/venues"
            className="px-6 py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-700 hover:border-blue hover:text-blue transition-all">
            Browse Venues
          </Link>
        </div>
      </div>
    </div>
  );
}

