"use client";
// components/GlobalErrorBoundary.tsx
// React class component — required by React for error boundaries.
// Catches any render/lifecycle errors in the tree below it,
// logs them to Postgres via /api/log-error, and shows a retry UI.
// Auto-retries once after 2 seconds for transient errors.

import { Component, ErrorInfo, ReactNode } from "react";
import { reportError }                     from "@/lib/errorMonitor";

interface Props  { children: ReactNode }
interface State  { error: Error | null; retried: boolean }

export default class GlobalErrorBoundary extends Component<Props, State> {
  state: State = { error: null, retried: false };

  static getDerivedStateFromError(error: Error): State {
    return { error, retried: false };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError({
      message: error.message,
      stack:   error.stack ?? info.componentStack ?? "",
      url:     typeof window !== "undefined" ? window.location.href : "",
    });

    // Auto-retry once for transient errors (network, chunk load failures)
    const isTransient =
      error.message.includes("ChunkLoad") ||
      error.message.includes("Loading chunk") ||
      error.message.includes("Failed to fetch") ||
      error.message.includes("NetworkError");

    if (isTransient && !this.state.retried) {
      setTimeout(() => {
        this.setState({ error: null, retried: true });
      }, 2000);
    }
  }

  handleReset = () => {
    this.setState({ error: null, retried: false });
  };

  render() {
    const { error } = this.state;

    if (error) {
      const isChunkError =
        error.message.includes("ChunkLoad") ||
        error.message.includes("Loading chunk") ||
        error.message.includes("Failed to fetch");

      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
          <div className="bg-white rounded-3xl shadow-card-hover max-w-md w-full p-8 text-center">
            <div className="text-5xl mb-4">{isChunkError ? "🔄" : "⚠️"}</div>
            <h2 className="font-display font-black text-2xl text-slate-900 mb-3">
              {isChunkError ? "Connection issue" : "Something went wrong"}
            </h2>
            <p className="text-slate-500 text-sm leading-relaxed mb-6">
              {isChunkError
                ? "A chunk failed to load. This usually fixes itself — retrying automatically…"
                : "An unexpected error occurred. Our team has been notified automatically."}
            </p>
            <div className="flex flex-col gap-3">
              <button
                onClick={this.handleReset}
                className="w-full py-3 bg-gradient-to-r from-blue to-blue-light text-white font-bold rounded-xl shadow-blue hover:-translate-y-0.5 transition-all"
              >
                Try Again
              </button>
              <button
                onClick={() => { window.location.href = "/"; }}
                className="w-full py-3 border-2 border-slate-200 rounded-xl font-bold text-slate-600 hover:border-blue transition-all"
              >
                Go to Homepage
              </button>
            </div>
            {!isChunkError && (
              <p className="text-xs text-slate-500 mt-4">
                Our team has a record of this failure and will investigate.
              </p>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

