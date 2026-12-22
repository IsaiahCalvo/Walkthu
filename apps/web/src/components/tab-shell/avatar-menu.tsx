"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { useRouter } from "next/navigation";
import { signOutAction } from "@/app/auth/actions";
import { isWebFeatureOn, webReleaseChannel } from "@/lib/release-channel";
import { accountFace } from "@/lib/account-face";
import { surveyAppUrl } from "@/lib/suite-apps";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { SyncStatusAvatarBadge } from "@/components/viewer/sync-status-rail";

type Props = {
  user: { id: string; email: string | null; displayName: string | null };
  /** Switch the tab shell back to Home before navigating to Settings (#371). */
  onOpenSettings?: () => void;
  /** The open walk: its sync state shows as the dot on your picture. */
  walkthroughId?: string | null;
};

// Rows take the shared menu row (13px words, 16px line, 10px inset), as
// Survey's menus. A one-line row keeps its 28px height by centring the line.
const ROW_BASE =
  "menu-row w-full cursor-pointer rounded-[4px] text-left text-[var(--ink)]";
// A thumb needs 44px (#620): on a touch screen or a phone every row is at
// least that tall; a mouse keeps the compact 28px rows.
const ROW = `${ROW_BASE} flex h-7 items-center leading-4 pointer-coarse:h-11 max-md:h-11`;
const ROW_TWO_LINES = `${ROW_BASE} block py-1.5 leading-4 pointer-coarse:min-h-11 max-md:min-h-11`;

export function AvatarMenu({ user, onOpenSettings, walkthroughId = null }: Props) {
  const [open, setOpen] = useState(false);
  // The menu slides back up and fades on the menu exit time when it closes.
  const [shown, leaving] = useExitPresence(open);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeMenu = useCallback(() => setOpen(false), []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef, onClose: closeMenu });
  const router = useRouter();
  // The panel only renders after a click, never on the server, so reading the
  // per-browser flag override here cannot cause a hydration mismatch.
  const [suiteOn] = useState(() => isWebFeatureOn("suite"));

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", onClickOutside);
      return () => document.removeEventListener("mousedown", onClickOutside);
    }
  }, [open]);

  // The same letters and colour as Home's picture (KAL-976).
  const face = accountFace(user);

  function openSettings() {
    setOpen(false);
    onOpenSettings?.();
    // Deep-link into the home Settings section. Home reads `?section` on mount.
    router.push("/?section=settings");
  }

  return (
    <div ref={ref} className="relative shrink-0" data-testid="avatar-menu">
      {/* The picture covers the whole button and its colour is your own, so
          hover and press are a ring round it (SUITE-RULES: a colour never
          takes a fill over it). */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="User menu"
        aria-expanded={open}
        className="group relative flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--text-secondary)] hover:text-[var(--text-primary)] after:absolute after:-inset-2 after:content-[''] pointer-coarse:h-11 pointer-coarse:w-11 pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] pointer-coarse:after:hidden max-md:h-11 max-md:w-11 max-md:min-h-[44px] max-md:min-w-[44px] max-md:after:hidden"
      >
        <span
          className="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold transition-shadow duration-[var(--motion-state)] ease-[var(--ease-state)] group-hover:shadow-[0_0_0_2px_var(--bg-elev-3)] group-active:shadow-[0_0_0_2px_var(--edge)] group-active:duration-0"
          style={{ background: face.fill, color: face.ink }}
        >
          {face.initials}
        </span>
      </button>
      {/* Owner 2026-12-08: the sync dot on your picture, on its edge at 4:30
          (the face's centre plus r/sqrt(2) each way, less half the 20px
          target), as Survey's. The face stays 24px when the button grows
          to 44px for a thumb, so it is placed from the centre. */}
      <div
        data-avatar-sync-badge=""
        className="absolute z-[1]"
        style={{ left: "calc(50% - 1.51px)", top: "calc(50% - 1.51px)" }}
      >
        <SyncStatusAvatarBadge walkthroughId={walkthroughId} />
      </div>
      {shown ? (
        <div
          ref={menuRef}
          onKeyDown={menuKeys}
          data-testid={leaving ? undefined : "avatar-menu-panel"}
          data-menu-motion=""
          {...leavingProps(leaving)}
          // z-[110]: the page under the tab strip is positioned and later in
          // the tree, so the menu must sit above it. On a phone it drops over
          // the viewer toolbar (z-95) and the tool dock (z-100); below those,
          // the toolbar covered Settings. Dialogs (z-200) stay above it.
          // Survey's menu look (KAL-789), as the walkthrough card menu.
          className="absolute right-0 top-8 z-[110] w-56 rounded-[8px] border border-[var(--rule)] bg-[var(--paper)] p-1 shadow-[var(--shadow-popover)] pointer-coarse:top-11 max-md:top-11"
          role={leaving ? undefined : "menu"}
        >
          <div className="px-2.5 py-1.5">
            {user.displayName && user.displayName.trim() ? (
              <div className="truncate text-[13px] font-semibold text-[var(--ink)]">
                {user.displayName}
              </div>
            ) : null}
            <div className="truncate text-[12px] text-[var(--ink-muted)]">
              {user.email ?? "(no email)"}
            </div>
          </div>
          <div role="separator" className="mx-[-4px] my-1 h-px bg-[var(--rule)]" />
          <button
            type="button"
            role="menuitem"
            onClick={openSettings}
            className={ROW}
          >
            Settings
          </button>
          {suiteOn ? (
            <a
              href={surveyAppUrl(webReleaseChannel())}
              target="_blank"
              rel="noopener"
              role="menuitem"
              onClick={() => setOpen(false)}
              className={ROW_TWO_LINES}
            >
              Open Survey
              <span className="block text-[11px] text-[var(--ink-muted)]">
                Same account as Walkthru
              </span>
            </a>
          ) : null}
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              className={ROW}
            >
              Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
