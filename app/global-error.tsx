"use client";

// app/global-error.tsx — Catches errors in the root layout itself.
// Next.js renders this INSTEAD of the root layout when an error
// bubbles up to the very top, so it MUST include <html> and <body>.
// It's the last line of defence against the dreaded "white screen
// of death" when the layout or a top-level provider crashes.

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Best-effort telemetry. The endpoint is rate-limited, so this is safe.
    fetch("/api/log-error", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({
        message:  error.message,
        digest:   error.digest,
        stack:    error.stack?.slice(0, 8000),
        category: "global-error-root",
        url:      typeof window !== "undefined" ? window.location.href : "server",
        time:     new Date().toISOString(),
      }),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body style={{
        margin: 0,
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f8fafc",
        fontFamily: "system-ui, -apple-system, sans-serif",
        color: "#0f172a",
        padding: "1rem",
      }}>
        <div style={{
          maxWidth: "32rem",
          width: "100%",
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: "1rem",
          padding: "2rem",
          textAlign: "center",
          boxShadow: "0 8px 24px rgba(0,0,0,0.04)",
        }}>
          <div aria-hidden="true" style={{ fontSize: "4rem", fontWeight: 900, color: "#e2e8f0", lineHeight: 1 }}>
            ⚠
          </div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 800, margin: "0.5rem 0" }}>
            Something went very wrong
          </h1>
          <p style={{ color: "#64748b", fontSize: "0.875rem", margin: "0 0 1.5rem" }}>
            The app failed to load. Your data is safe — please try again or return home.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <button
              onClick={reset}
              style={{
                padding: "0.75rem 1rem",
                background: "#0A4D92",
                color: "#fff",
                fontWeight: 700,
                border: "none",
                borderRadius: "0.5rem",
                cursor: "pointer",
                fontSize: "0.875rem",
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                padding: "0.75rem 1rem",
                background: "#fff",
                color: "#0f172a",
                fontWeight: 700,
                border: "1px solid #e2e8f0",
                borderRadius: "0.5rem",
                textDecoration: "none",
                fontSize: "0.875rem",
              }}
            >
              Go home
            </Link>
          </div>

          {error.digest && (
            <div style={{
              marginTop: "1.5rem",
              paddingTop: "1rem",
              borderTop: "1px solid #e2e8f0",
              fontSize: "0.7rem",
              fontFamily: "ui-monospace, monospace",
              color: "#94a3b8",
            }}>
              Trace: {error.digest}
            </div>
          )}
        </div>
      </body>
    </html>
  );
}
