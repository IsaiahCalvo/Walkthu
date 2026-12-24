"use client";

import { autoUpdate, FloatingPortal, offset, shift, useFloating } from "@floating-ui/react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { SyncStatusView } from "@/lib/sync-status";
import { BUTTON_PRIMARY } from "@/components/upload/home/home-control-classes";
import { Spinner } from "@/components/spinner";
import { SIDE_STRIP_BUTTON } from "./side-rail-look";
import { useExitPresence } from "./use-exit-presence";
import { useSyncStatus } from "./use-sync-status";
import { useSyncTracked } from "@/lib/sync-badge-target";
import { watchLightPopover } from "@/lib/dismiss-rules";

// Flag "sync-status": Survey's SyncStatusChip in its compact form, the one
// Survey shows at the foot of its icon rail (src/components/SyncStatusChip.jsx,
// CompactSyncStatusChip). A 10px dot (a 14px spinner while syncing) on a
// button that hovers like the rail's other buttons, the words in its tooltip.
// Clicking the dot opens the details card in every state (including green
// "Up to date"), showing the current status, detail sentence, and a Retry now
// action (SUITE-RULES, "Menu text and save status", issue #414).

// Owner 2026-12-08: the rail foot no longer shows it. The dot sits on your
// picture at the foot of the left rail (floor-rail-foot.tsx, KAL-999), as
// Survey's does; the viewer only says which open walk syncs
// (lib/sync-badge-target).

/** Where the badge's card opens: beside the closed rail, or over the band under an open panel. */
export type BadgeSide = "right" | "up";

/** Gated wrapper for the avatar: the flag, and a walk the viewer edits from the account. */
export function SyncStatusAvatarBadge({ walkthroughId, side }: { walkthroughId: string | null; side: BadgeSide }) {
  const flagOn = useWebFeatureOn("sync-status");
  const tracked = useSyncTracked(walkthroughId);
  const shown = flagOn && tracked && Boolean(walkthroughId);
  const { status, retry } = useSyncStatus(walkthroughId ?? "", shown);
  if (!shown) return null;
  return <SyncStatusControl status={status} onRetry={retry} badge={side} />;
}

/** The save status in words, in the account menu: a finger can't hit the dot. */
export function SyncStatusMenuRow({ walkthroughId }: { walkthroughId: string }) {
  const flagOn = useWebFeatureOn("sync-status");
  const shown = useSyncTracked(walkthroughId) && flagOn;
  const { status, retry } = useSyncStatus(walkthroughId, shown);
  if (!shown) return null;
  return (
    <div data-testid="account-sync-row" className="hidden items-center gap-2 border-b border-[var(--rule)] px-3 py-2 text-[12px] leading-[1.3] pointer-coarse:flex">
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-[var(--text-1)]">{status.label}</span>
        <span className="block text-[var(--text-2)]">{status.message}</span>
      </span>
      {status.signIn ? (
        <a href={syncSignInHref()} className={BUTTON_PRIMARY} data-state-control>Sign in</a>
      ) : status.state === "synced" ? null : (
        <button
          type="button"
          aria-label="Retry now"
          onClick={retry}
          className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full p-0 text-[var(--text-2)]"
        >
          <RetryIcon />
        </button>
      )}
    </div>
  );
}

export function SyncStatusControl({
  status,
  onRetry,
  badge,
}: {
  status: SyncStatusView;
  onRetry?: () => void;
  /** The small dot on your picture, and where its card opens. */
  badge?: BadgeSide;
}) {
  const [open, setOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { refs, floatingStyles } = useFloating<HTMLButtonElement>({
    placement: badge === "up" ? "top-start" : "right-end",
    strategy: "fixed",
    transform: false,
    middleware: [offset(badge === "up" ? 14 : badge ? 18 : 13), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });

  // The shared dismiss rules (lib/dismiss-rules.ts): a press outside closes
  // the card and still does its job (R1), a press on the bare page only
  // closes it (R2), Escape closes only the topmost layer (R5), before the
  // Node card under it.
  useEffect(() => {
    if (!open) return undefined;
    return watchLightPopover({
      contains: (target) =>
        Boolean(rootRef.current?.contains(target) || refs.floating.current?.contains(target)),
      close: (_event, reason) => {
        setOpen(false);
        if (reason === "escape") refs.domReference.current?.focus();
      },
    });
  }, [open, refs.domReference, refs.floating]);

  // A sign-in that ended opens its own card, once: until the person signs in
  // again, nothing they do here is kept (#1075).
  const [askedToSignIn, setAskedToSignIn] = useState(false);
  if (Boolean(status.signIn) !== askedToSignIn) {
    setAskedToSignIn(Boolean(status.signIn));
    setOpen(Boolean(status.signIn));
  }

  const activate = () => {
    setOpen((value) => !value);
  };

  const spoken = `${status.label.replace(/(\.\.\.|…)$/, "")}. ${status.message}`;

  return (
    <div ref={rootRef} data-testid="sync-status" data-state={status.state} className="relative flex justify-center">
      <button
        ref={refs.setReference}
        type="button"
        aria-label={spoken}
        aria-expanded={open}
        aria-controls={open ? "sync-status-details" : undefined}
        data-tip={open ? "" : status.label}
        data-tip-side={badge === "up" ? "above" : "right"}
        data-sync-badge={badge ? status.state : undefined}
        onClick={activate}
        className={badge ? BADGE_BUTTON : SIDE_STRIP_BUTTON}
      >
        {badge ? <BadgeDot status={status} /> : <StatusMark status={status} />}
      </button>
      {/* Read out when the words change, never on every poll. */}
      <span aria-live="polite" className="sr-only">
        {status.label}
      </span>
      {shown ? (
        badge ? (
          // The rail sits in a lower layer than the viewer's toolbar and
          // dock, so a card left inside it draws under them.
          <FloatingPortal>
            <DetailsCard
              status={status}
              leaving={leaving}
              onRetry={onRetry}
              onClose={() => setOpen(false)}
              position={floatingStyles}
              setCard={refs.setFloating}
              up={badge === "up"}
            />
          </FloatingPortal>
        ) : (
          <DetailsCard
            status={status}
            leaving={leaving}
            onRetry={onRetry}
            onClose={() => setOpen(false)}
            position={floatingStyles}
            setCard={refs.setFloating}
          />
        )
      ) : null}
    </div>
  );
}

/** Sign in, then back to this very page. */
export function syncSignInHref() {
  return `/auth?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}`;
}

/** Survey's details card: status summary that wraps, and a round Retry now button. */
function DetailsCard({
  status,
  leaving,
  onRetry,
  onClose,
  position,
  setCard,
  up = false,
}: {
  status: SyncStatusView;
  leaving: boolean;
  onRetry?: () => void;
  onClose: () => void;
  position: CSSProperties;
  setCard: (node: HTMLDivElement | null) => void;
  /** Opens over your picture, sliding up like the menus there. */
  up?: boolean;
}) {
  return (
    <div
      ref={setCard}
      id="sync-status-details"
      style={position}
      role="dialog"
      aria-label="Sync status details"
      className={`z-[200] flex w-[min(320px,calc(100vw-32px))] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-1)] py-[7px] pl-[10px] pr-2 text-[12px] text-[var(--text-1)] shadow-[var(--shadow-popover)] ${
        leaving
          ? up
            ? "pointer-events-none [animation:wt-card-out-up_var(--motion-menu-exit)_var(--ease-in)_forwards]"
            : "pointer-events-none [animation:wt-card-out-left_var(--motion-menu-exit)_var(--ease-in)_forwards]"
          : up
            ? "[animation:wt-card-in-up_var(--motion-menu)_var(--ease-out)]"
            : "[animation:wt-card-in-left_var(--motion-menu)_var(--ease-out)]"
      }`}
    >
      <span data-sync-message="" className="min-w-0 flex-1 leading-[1.3]">
        <span className="block font-semibold text-[var(--text-1)]">{status.label}</span>
        <span className="block text-[var(--text-2)]">{status.message}</span>
      </span>
      {status.signIn ? (
        <a href={syncSignInHref()} className={BUTTON_PRIMARY} data-state-control>
          Sign in
        </a>
      ) : onRetry ? (
        <button
          type="button"
          aria-label="Retry now"
          data-tip="Retry now"
          data-tip-side="above"
          onClick={() => {
            onClose();
            onRetry();
          }}
          className="grid h-7 w-7 shrink-0 cursor-pointer pointer-coarse:h-11 pointer-coarse:w-11 place-items-center rounded-full p-0 text-[var(--text-2)]"
        >
          <RetryIcon />
        </button>
      ) : null}
    </div>
  );
}

// A 14px target round an 8px dot with a 2px ring of the rail's own fill,
// as Survey's avatar badge (SyncStatusChip.jsx, BadgeSyncStatusDot).
const BADGE_BUTTON =
  "grid h-3.5 w-3.5 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0";

/** The avatar's dot. No spinner here: Saving shows as the amber dot. */
function BadgeDot({ status }: { status: SyncStatusView }) {
  return (
    <span
      aria-hidden="true"
      className="box-content block h-2 w-2 rounded-full border-2 border-[var(--bg-chrome)] transition-[background-color] duration-[var(--motion-state)] ease-[var(--ease-state)]"
      style={{ background: status.dot }}
    />
  );
}

/** The dot, or a spinner in its place while syncing. Only the dot takes the status colour. */
function StatusMark({ status }: { status: SyncStatusView }) {
  if (status.state === "syncing") return <Spinner size={14} color={status.dot} />;
  return (
    <span
      aria-hidden="true"
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
      style={{ background: status.dot }}
    />
  );
}

/** Survey's retry glyph (its Icons.jsx "retry"), 17px. */
export function RetryIcon() {
  return (
    <svg width={17} height={17} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M20 11a8 8 0 1 0-2.34 5.66" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M20 5v6h-6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
