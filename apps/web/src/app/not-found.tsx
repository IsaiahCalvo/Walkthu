"use client";

import Link from "next/link";
import { useEffect } from "react";

// Shown for a wrong address or a share link that no longer works. Next's own
// 404 page paints the body white (or black in dark mode), which showed as
// white bands beside the app on a phone held sideways, where the page leaves
// room for the camera and rounded corners.
export default function NotFound() {
  useEffect(() => {
    const before = document.title;
    document.title = "Page not found | Walkthru";
    return () => {
      document.title = before;
    };
  }, []);
  return (
    <main className="flex h-full min-h-0 w-full items-center justify-center overflow-y-auto bg-[var(--bg-canvas-deep)] px-6 py-10">
      <div className="w-full max-w-[360px] text-center">
        <h1 className="text-[20px] font-semibold">This page isn’t here</h1>
        <p className="mt-2 text-[14px] leading-[1.5] text-[var(--text-secondary)]">
          The link may be old or mistyped.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-10 items-center rounded-[6px] bg-[var(--accent)] px-5 text-[13px] font-semibold text-[var(--on-accent)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--accent-hover)] active:bg-[var(--accent-pressed)]"
        >
          Go home
        </Link>
      </div>
    </main>
  );
}
