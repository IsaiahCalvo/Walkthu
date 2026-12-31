"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouterLocation } from "@/lib/web-runtime/navigation";
import { takePaintedRailsDown } from "@/lib/painted-rails";
import { walkthroughReturnPath } from "@/lib/walkthrough-return-path";
import { signOutAction } from "@/app/auth/actions";
import { DialogCloseButton } from "@/components/dialog-close-button";
import { PhoneBackBar } from "@/components/viewer/phone-walk-frame";

/**
 * Anchor the compact notice to the plan below the main toolbar.
 * The fallback stays below the loading viewer's toolbar skeleton.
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

/** A phone has no tabs to leave by: Back stands over the message. */
function WithPhoneBack({ children }: { children: ReactNode }) {
  // The rails drawn while it was opening would stand round the message.
  useLayoutEffect(() => void takePaintedRailsDown(), []);
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <PhoneBackBar />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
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
  // The notice over a walk can be put away; a later failure shows it again.
  const [closed, setClosed] = useState(false);
  // Back online, it tries once more by itself.
  const retry = useRef(onRetry);
  useEffect(() => { retry.current = onRetry; }, [onRetry]);
  useEffect(() => {
    const again = () => retry.current?.();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);
  if (compact && closed) return null;
  const box = (
    <div
      data-load-failure={compact ? "compact" : undefined}
      className={
        compact
          ? // Under an open Node card (z-10, popup-styles.ts): on a phone it covered the card's tabs.
            // A phone's 36px tool rail stands over the page's left edge: 12px clear of it.
            "absolute right-[calc(var(--notes-rail-width,48px)+12px)] top-16 z-[9] max-w-sm rounded border border-[var(--border-2)] bg-[var(--bg-elev-1)] px-4 py-3 shadow-lg max-sm:left-3 max-sm:right-3 max-sm:top-16 max-sm:max-w-none phone:left-[48px]"
          : "flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6"
      }
    >
      {compact ? (
        <span className="float-right -mr-1.5 -mt-0.5 ml-3">
          <DialogCloseButton onClick={() => setClosed(true)} label="Close notice" touchTarget />
        </span>
      ) : null}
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
            Try again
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
  return compact ? <InViewerArea>{box}</InViewerArea> : <WithPhoneBack>{box}</WithPhoneBack>;
}

/** A walk that will not open here, and why: in Archive, gone, or another account's. */
export function WalkthroughGone({
  reason,
  walkthroughId,
}: {
  reason: "not-found" | "archived" | "wrong-account";
  walkthroughId: string;
}) {
  if (reason === "wrong-account") return <WalkthroughWrongAccount walkthroughId={walkthroughId} />;
  return reason === "archived" ? (
    <WalkthroughLoadFailure
      title="This walkthrough is in Archive"
      message="Its owner can restore it from Archive to open it again."
      homeLink
    />
  ) : (
    <WalkthroughLoadFailure
      title="Walkthrough not found"
      message="It may have been deleted, or you may not have access."
      homeLink
    />
  );
}

/**
 * A walk shared with another email, opened from the invite while signed in
 * with this account. Same words and way out as Survey's invite page: sign out,
 * then sign back in with the invited email and land on this walk again.
 */
export function WalkthroughWrongAccount({
  walkthroughId,
  signOut = signOutAction,
}: {
  walkthroughId: string;
  signOut?: (formData: FormData) => void | Promise<void>;
}) {
  const { pathname, search } = useRouterLocation();
  return (
    <WithPhoneBack>
    <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)] px-6">
      <div role="alert" className="max-w-md text-center" data-wrong-account>
        <h1 className="text-lg font-semibold text-[var(--text-primary)]">
          Wrong account
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          This walk was shared with a different email address. Sign out and
          sign back in with the invited email to open it.
        </p>
        <div className="mt-3 flex items-center justify-center gap-2">
          <Link
            href="/"
            className="inline-block rounded border border-[var(--border-2)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
          >
            Go to Home
          </Link>
          <form action={signOut}>
            <input
              type="hidden"
              name="next"
              value={walkthroughReturnPath(walkthroughId, new URLSearchParams(search), pathname)}
            />
            <button
              type="submit"
              className="rounded bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--on-accent)]"
            >
              Sign out and switch
            </button>
          </form>
        </div>
      </div>
    </div>
    </WithPhoneBack>
  );
}
