"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BUTTON_PRIMARY } from "@/components/upload/home/home-control-classes";
import { PhoneSheet } from "@/components/phone-sheet";
import { Spinner } from "@/components/spinner";
import { accountFace, accountName } from "@/lib/account-face";
import { usePhoneLayout } from "@/lib/phone-layout";
import { useSyncTracked } from "@/lib/sync-badge-target";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { VIEW_ONLY, WALKTHROUGH_LOCKED } from "@/lib/walkthrough-lock-copy";
import { PHONE_RAIL_BUTTON } from "./phone-rail-look";
import { signInHereHref } from "@/lib/sign-in-here";
import { RetryIcon } from "./sync-status-rail";
import { useSyncStatus } from "./use-sync-status";
import { useViewerMode } from "./viewer-mode";

// Survey's phone has no tab strip over an open document (AppShell: "The phone
// viewer has no tab strip"): Back stands at the left of its one header row,
// your picture with the save dot at the foot of its rail, and Rename in its
// More menu. What holds the walk (the tab shell, or the page for files kept
// on this device) hands those to the viewer here. A public link has no
// holder, so it shows none of them.

type PhoneWalkFrame = {
  onBack: () => void;
  /** Leaves the walk for good: its tab closes too. Without it, onBack leaves it. */
  onCloseWalk?: (walkthroughId: string) => void;
  onRename: (walkthroughId: string, name: string) => void;
  /** Whose picture stands on the rail. None for a file kept on this device. */
  user: { id: string; email: string | null; displayName: string | null } | null;
  /** Home, opened at an address of its own: Settings, or its Connected services. */
  onOpenHome?: (query: string) => void;
  /** Came by a guest link: this document is all there is, so nothing leads Home. */
  noHome?: boolean;
};

const FrameContext = createContext<PhoneWalkFrame | null>(null);

export const PhoneWalkFrameProvider = FrameContext.Provider;

/** The walk's holder on any screen, for a way out of a file that did not open. */
export function useWalkFrame(): PhoneWalkFrame | null {
  return useContext(FrameContext);
}

/** The walk's holder, on a phone only. */
export function usePhoneWalkFrame(): PhoneWalkFrame | null {
  const frame = useContext(FrameContext);
  const phone = usePhoneLayout();
  return phone ? frame : null;
}

export type WalkAccount = {
  /** Null for a file kept on this device: the Guest face. */
  user: PhoneWalkFrame["user"];
  /** Null for a guest from a link, who has no Home to open. */
  onOpenHome: ((query: string) => void) | null;
};

/**
 * On a desk: whose picture stands at the foot of the left rail
 * (floor-rail-foot.tsx). A public link has none.
 */
export function useWalkAccount(): WalkAccount | null {
  const frame = useContext(FrameContext);
  const phone = usePhoneLayout();
  const user = frame?.user ?? null;
  const onOpenHome = frame?.onOpenHome;
  const noHome = frame?.noHome ?? false;
  return useMemo(
    () => (!phone && onOpenHome ? { user, onOpenHome: noHome ? null : onOpenHome } : null),
    [phone, user, onOpenHome, noHome],
  );
}

/** Survey's header Back: a 17px chevron on a 44px target. */
export function PhoneBackButton() {
  const frame = usePhoneWalkFrame();
  if (!frame || frame.noHome) return null;
  return (
    <button
      type="button"
      aria-label="Back to documents"
      data-testid="phone-back"
      onClick={frame.onBack}
      className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-[5px] text-[var(--text-primary)]"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        <path d="M15 18L9 12L15 6" />
      </svg>
    </button>
  );
}

/** The header row of a walk that is not open yet, or could not open. */
export function PhoneBackBar({ children }: { children?: ReactNode }) {
  if (!usePhoneWalkFrame()) return null;
  return (
    <div className="flex h-11 shrink-0 items-center border-b border-[var(--border-1)] bg-[var(--bg-chrome)]">
      <PhoneBackButton />
      {children}
    </div>
  );
}

/**
 * Your picture at the foot of the rail, with the save status as its dot. A
 * tap opens a sheet with the words, and Retry now where a retry can help
 * (SUITE-RULES, "Menu text and save status").
 */
export function PhoneRailAccount({ walkthroughId }: { walkthroughId: string }) {
  const user = usePhoneWalkFrame()?.user ?? null;
  if (!user) return null;
  return <RailAccount walkthroughId={walkthroughId} user={user} />;
}

function RailAccount({ walkthroughId, user }: { walkthroughId: string; user: NonNullable<PhoneWalkFrame["user"]> }) {
  const [open, setOpen] = useState(false);
  const { mode, locked } = useViewerMode();
  const flagOn = useWebFeatureOn("sync-status");
  const synced = useSyncTracked(walkthroughId) && flagOn;
  const { status, retry } = useSyncStatus(walkthroughId, synced);
  // A sign-in that ended opens the sheet, once: until the person signs in
  // again, nothing they do here is kept (#1075).
  const [askedToSignIn, setAskedToSignIn] = useState(false);
  if (Boolean(status.signIn) !== askedToSignIn) {
    setAskedToSignIn(Boolean(status.signIn));
    setOpen(Boolean(status.signIn));
  }
  const face = accountFace(user);
  const name = accountName(user);
  const word = synced ? `${status.label.replace(/(\.\.\.|…)$/, "")}. ` : "";
  return (
    <>
      <button
        type="button"
        data-testid="phone-rail-account"
        data-sync-state={synced ? status.state : undefined}
        aria-label={`${word}Your account`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={PHONE_RAIL_BUTTON}
      >
        <span className="phone-rail-face" style={{ background: face.fill, color: face.ink }}>
          {face.initials}
          {synced ? <span aria-hidden="true" className="phone-rail-face__dot" style={{ background: status.dot }} /> : null}
        </span>
      </button>
      {synced ? <span aria-live="polite" className="sr-only">{status.label}</span> : null}
      {/* Out of the rail: its layer sits under the bars at the foot. */}
      {createPortal(
      <PhoneSheet
        open={open}
        onClose={() => setOpen(false)}
        label="Save status"
        title={name}
        subtitle={user.email && user.email !== name ? user.email : undefined}
        testId="phone-account-sheet"
      >
        {synced ? (
          <div className="-mt-3 flex min-h-11 items-center gap-2.5 py-2" role="status" data-sync-state={status.state}>
            {status.state === "syncing" ? (
              <Spinner size={12} color={status.dot} />
            ) : (
              <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: status.dot }} />
            )}
            <p className="m-0 min-w-0 flex-1 text-[13px] leading-[18px] text-[var(--text-secondary)]">
              <strong className="block font-semibold text-[var(--text-primary)]">{status.label}</strong>
              {status.state === "synced" ? null : <span className="block">{status.message}</span>}
            </p>
            {status.signIn ? (
              <a href={signInHereHref()} className={BUTTON_PRIMARY} data-state-control>
                Sign in
              </a>
            ) : status.state === "synced" ? null : (
              <button
                type="button"
                aria-label="Retry now"
                onClick={retry}
                className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--text-secondary)]"
              >
                <RetryIcon />
              </button>
            )}
          </div>
        ) : mode === "readonly" ? (
          // Nothing of theirs is saved here, so there is no save status to show.
          <p className="-mt-3 mb-0 flex min-h-11 items-center py-2 text-[13px] leading-[18px] text-[var(--text-secondary)]">{locked ? WALKTHROUGH_LOCKED : VIEW_ONLY}</p>
        ) : null}
      </PhoneSheet>,
      document.body,
      )}
    </>
  );
}
