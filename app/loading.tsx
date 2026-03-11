export default function Loading() {
  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* ── 1. HERO SKELETON ─────────────────────────────────────────────── */}
      <div className="w-full h-72 md:h-96 bg-slate-200 animate-pulse" />

      <div className="container max-w-7xl mx-auto px-4 py-12">
        
        {/* ── 2. PAGE TITLE / FILTERS SKELETON ────────────────────────────── */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-10">
          <div className="w-48 h-10 bg-slate-200 rounded-xl animate-pulse" />
          <div className="flex gap-2">
            <div className="w-24 h-10 bg-slate-200 rounded-xl animate-pulse hidden sm:block" />
            <div className="w-24 h-10 bg-slate-200 rounded-xl animate-pulse hidden sm:block" />
          </div>
        </div>

        {/* ── 3. GRID CARDS SKELETON ──────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(6)].map((_, i) => (
            <div 
              key={i} 
              className="bg-white rounded-3xl border border-slate-100 overflow-hidden shadow-sm flex flex-col h-full"
            >
              {/* Image Placeholder */}
              <div className="w-full aspect-[16/9] bg-slate-200 animate-pulse" />
              
              {/* Content Area */}
              <div className="p-6 flex flex-col flex-1">
                {/* Category & Time Badges */}
                <div className="flex justify-between items-center mb-4">
                  <div className="h-6 w-24 bg-blue/10 rounded-lg animate-pulse" />
                  <div className="h-4 w-16 bg-slate-100 rounded-md animate-pulse" />
                </div>

                {/* Title Lines */}
                <div className="space-y-2 mb-4">
                  <div className="h-5 bg-slate-200 rounded-md animate-pulse w-full" />
                  <div className="h-5 bg-slate-200 rounded-md animate-pulse w-4/5" />
                </div>

                {/* Excerpt Lines */}
                <div className="space-y-2 mt-2 mb-6">
                  <div className="h-3 bg-slate-100 rounded-md animate-pulse w-full" />
                  <div className="h-3 bg-slate-100 rounded-md animate-pulse w-full" />
                  <div className="h-3 bg-slate-100 rounded-md animate-pulse w-3/4" />
                </div>

                {/* Footer (Author / CTA) */}
                <div className="mt-auto pt-5 border-t border-slate-50 flex items-center justify-between">
                  {/* Author Avatar & Name */}
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-full bg-slate-200 animate-pulse" />
                    <div className="h-3 w-20 bg-slate-200 rounded-md animate-pulse" />
                  </div>
                  {/* Read Article Button */}
                  <div className="h-3 w-24 bg-slate-200 rounded-md animate-pulse" />
                </div>
              </div>
            </div>
          ))}
        </div>

      </div>
    </div>
  );
}

