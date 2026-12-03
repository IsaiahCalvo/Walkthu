"use client";

import Link from "next/link";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The compact notice sits in the viewer's own area, under the tool bar rows
 * and inside the rails, so nothing covers it and it covers nothing (#651).
 * Until the viewer has mounted it sits inline, under one tool bar row.
 */
function InViewerArea({ children }: { children: ReactNode }) {
  const [area, setArea] = useState<HTMLElement | null>(null);
  const watching = useRef<MutationObserver | null>(null);
  const anchor = useCallback((node: HTMLSpanElement | null) => {
    watching.current?.disconnect();
    watching.current = null;
    if (!node) return;
    const tab = node.parentElement;
    const find = () => tab?.querySelector<HTMLElement>("[data-popup-portal]") ?? null;
    const found = find();
    if (found) {
      setArea(found);
      return;
    }
    if (!tab || typeof MutationObserver === "undefined") return;
    const watch = new MutationObserver(() => {
      const late = find();
      if (!late) return;
      watch.disconnect();
      setArea(late);
    });
    watch.observe(tab, { childList: true, subtree: true });
    watching.current = watch;
  }, []);
  return (
    <>
      <span ref={anchor} hidden />
      {area ? createPortal(children, area) : children}
    </>
  );
}

export function WalkthroughLoadFailure({
  title,
  message,
  onRetry,
  compact = false,
  homeLink = false,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  compact?: boolean;
  /** A way out when there is nothing to retry, such as a deleted walkthrough. */
  homeLink?: boolean;
}) {
  const box = (
    <div
      data-load-failure={compact ? "compact" : undefined}
      className={
        compact
          ? "absolute right-[calc(var(--notes-rail-width,48px)+12px)] top-3 z-50 max-w-sm rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 py-3 shadow-lg max-sm:left-3 max-sm:right-3 max-sm:top-16 max-sm:max-w-none"
          : "flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6"
      }
    >
      <div role="alert" className={compact ? "text-left" : "max-w-md text-center"}>
        <h1 className={compact ? "text-sm font-semibold text-[var(--text-primary)]" : "text-lg font-semibold text-[var(--text-primary)]"}>
          {title}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{message}</p>
        {onRetry ? (
          <button
            type="button"
            className="mt-3 rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
            onClick={onRetry}
          >
            Retry
          </button>
        ) : null}
        {homeLink ? (
          <Link
            href="/"
            className="mt-3 inline-block rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
          >
            Go to Home
          </Link>
        ) : null}
      </div>
    </div>
  );
  return compact ? <InViewerArea>{box}</InViewerArea> : box;
}
