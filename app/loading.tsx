export default function Loading() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-slate-50 px-4"
      role="status"
      aria-busy="true"
      aria-label="Loading page"
    >
      <div className="text-center">
        <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-[#0A4D92]" />
        <p className="text-sm font-bold text-slate-500">Loading…</p>
      </div>
    </div>
  );
}
