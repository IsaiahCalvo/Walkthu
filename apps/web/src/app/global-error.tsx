"use client";

import { useEffect } from "react";
import { reportBrowserCrash } from "@/lib/browser-crash-report";
import { lazyBrowserSupabase } from "@/lib/lazy-browser-supabase";

// Last-resort screen when the whole app fails to render. Reports the crash,
// then offers a reload.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    try {
      reportBrowserCrash(lazyBrowserSupabase, "react", error);
    } catch {
      // Never let reporting break the fallback screen.
    }
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#131315",
          color: "#e8e7e2",
          padding: 16,
        }}
      >
        <div style={{ maxWidth: 360, textAlign: "center" }}>
          <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ fontSize: 14, color: "#9a9a97", margin: "0 0 16px" }}>
            We have been told about it. Your saved work is safe.
          </p>
          <button
            onClick={() => reset()}
            style={{
              padding: "10px 16px",
              borderRadius: 8,
              border: "none",
              background: "#e07a5e",
              color: "#131315",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
