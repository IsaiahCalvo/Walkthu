"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { signOutAction } from "@/app/auth/actions";
import { accountMenuFooter } from "@/components/upload/home/account-menu-footer";
import { HelpSupportDialog } from "@/components/upload/home/help-support-dialog";
import { HomeIcon } from "@/components/upload/home/home-icons";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { goSignIn } from "@/components/device/sign-in-link";
import { accountFace, accountName, GUEST } from "@/lib/account-face";
import { useBackLayer } from "@/lib/back-layer";
import { offersDesktopApp } from "@/lib/desktop/desktop-app";
import { useMenuKeyboard } from "@/lib/menu-keyboard";
import { usePhoneLayout } from "@/lib/phone-layout";

type FaceProps = { ref: RefObject<HTMLButtonElement | null>; open: boolean; onClick: () => void };

/**
 * Where the menu stands by a picture in a narrow rail, which has no room for
 * it (Survey's ProfileMenu `sideways`): beside the rail while no panel is
 * open, above the picture while one is.
 */
export type AccountMenuBeside = "rail" | "panel";

function besideSpot(button: HTMLElement, beside: AccountMenuBeside): CSSProperties {
  const box = button.getBoundingClientRect();
  return beside === "rail"
    ? { position: "fixed", left: box.right + 18, bottom: window.innerHeight - box.bottom - 2 }
    : { position: "fixed", left: Math.max(8, box.left), bottom: window.innerHeight - box.top + 14 };
}

/**
 * Survey's account menu (HubShell ProfileMenu, KAL-907 round 5), the one Home
 * and an open walk share (KAL-999). On Home it opens 6px
 * above the account button inside the rail (below it on a phone), slides up
 * 8px over --motion-menu and fades out over --motion-menu-exit. Your picture,
 * name and email once; Settings / Account, Connected Storage, Keyboard
 * shortcuts (not on a phone), Help & support and Sign out, which asks first
 * in place; the version and build at the foot. A transparent scrim takes the
 * first press outside it, so that press only closes the menu. Keyboard:
 * focus goes to the first row, the arrows move, Escape or Tab out close it
 * with focus back on the button. With no account (`user: null`) it is the same
 * menu for "Guest", with Sign in where Sign out stands (KAL-1001).
 */
export function AccountMenu({ user: account, renderFace, beside, status, onSettings, onArchive, onStorage, onShortcuts }: {
  user: { id: string; email: string | null; displayName: string | null } | null;
  /** The button that opens it: your picture. */
  renderFace: (props: FaceProps) => ReactNode;
  beside?: AccountMenuBeside;
  /** Under your name: the open walk's save status. */
  status?: ReactNode;
  onSettings: () => void;
  /** Home on a phone, which has no Archive row of its own. */
  onArchive?: () => void;
  onStorage?: () => void;
  onShortcuts: () => void;
}) {
  const user = account ?? GUEST;
  const [open, setOpen] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [shown, leaving] = useExitPresence(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => {
    setOpen(false);
    setConfirmSignOut(false);
  }, []);
  const menuKeys = useMenuKeyboard({ open, menuRef, triggerRef: trigger, onClose: closeMenu });
  // Back (the gesture or Android's button) closes it first on a phone.
  useBackLayer(open, closeMenu);
  const phone = usePhoneLayout();
  const name = accountName(user);
  const face = accountFace(user);
  const [spot, setSpot] = useState<CSSProperties | undefined>(undefined);
  const [versionLine, buildLine] = accountMenuFooter();
  useEffect(() => {
    if (!open) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
        trigger.current?.focus();
      }
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, closeMenu]);
  const go = (run: () => void) => () => {
    closeMenu();
    run();
  };
  const openMenu = () => {
    setSpot(beside && trigger.current ? besideSpot(trigger.current, beside) : undefined);
    setOpen(true);
  };
  const menu = shown ? (
    <>
      {leaving ? null : (
        <div
          aria-hidden="true"
          className="home-account-scrim"
          data-plain-states=""
          data-testid="account-menu-scrim"
          onPointerDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            closeMenu();
          }}
        />
      )}
      <div
        ref={leaving ? undefined : menuRef}
        role={leaving ? undefined : "menu"}
        aria-label="Account menu"
        data-testid={leaving ? undefined : "account-menu"}
        data-menu-motion={phone ? "" : "up"}
        {...leavingProps(leaving)}
        onKeyDown={menuKeys}
        style={spot}
        className="home-account-menu phone:bottom-auto! phone:left-auto! phone:right-0 phone:top-[calc(100%+8px)]"
      >
        <div className="home-account-menu__head">
          <span aria-hidden="true" className="grid size-[34px] shrink-0 place-items-center rounded-full text-[13px] font-semibold"
            style={{ background: face.fill, color: face.ink }}>{face.initials}</span>
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-semibold leading-[1.4]">{name}</span>
            {!account || (user.email && user.email !== name) ? <span className="block truncate text-[11px] leading-[1.4] text-[var(--ink-muted)]">{account ? user.email : "Not signed in"}</span> : null}
          </span>
        </div>
        {status}
        <div className="home-account-menu__rows">
          {onArchive ? (
            <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row desk:hidden!"
              onClick={go(onArchive)}>
              <HomeIcon name="clock" /> Archive
            </button>
          ) : null}
          <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" onClick={go(onSettings)}>
            <HomeIcon name="settings" /> Settings / Account
          </button>
          {onStorage ? (
            <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" onClick={go(onStorage)}>
              <HomeIcon name="cloud" /> Connected Storage
            </button>
          ) : null}
          {offersDesktopApp() ? (
            <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row"
              onClick={go(() => window.open("/desktop-app.html", "_blank", "noopener"))}>
              <HomeIcon name="monitorDown" /> Get the desktop app
            </button>
          ) : null}
          {/* Desktop only, as Survey's: a phone has no keys to list. */}
          {phone ? null : (
            <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row"
              onClick={go(onShortcuts)}>
              <HomeIcon name="keyboard" /> Keyboard shortcuts
            </button>
          )}
          <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" data-help-menu-item=""
            onClick={go(() => setHelpOpen(true))}>
            <HomeIcon name="infoCircle" /> Help &amp; support
          </button>
          {!account ? (
            <button type="button" role="menuitem" data-plain-states="" className="hub-menu-row" onClick={go(goSignIn)}>
              <HomeIcon name="login" /> Sign in
            </button>
          ) : confirmSignOut ? (
            <div className="home-signout-confirm" role="group" aria-label="Sign out of Walkthru?" data-testid="sign-out-confirm">
              <div className="home-signout-confirm__copy">Sign out of Walkthru?</div>
              <form action={signOutAction} onSubmit={forgetKeptHome} className="home-signout-confirm__buttons">
                <button type="button" data-plain-states="" onClick={() => setConfirmSignOut(false)}>Cancel</button>
                <button type="submit" data-plain-states="" className="is-danger">Sign out</button>
              </form>
            </div>
          ) : (
            <button type="button" role="menuitem" data-plain-states="" data-danger="true" className="hub-menu-row is-danger"
              onClick={() => setConfirmSignOut(true)}>
              <HomeIcon name="signout" /> Sign out
            </button>
          )}
        </div>
        <div className="home-account-menu__foot" data-testid="account-menu-footer">
          <span>{versionLine}</span>
          <span>{buildLine}</span>
        </div>
      </div>
    </>
  ) : null;
  return (
    <>
      {renderFace({ ref: trigger, open, onClick: () => (open ? closeMenu() : openMenu()) })}
      {beside && menu ? createPortal(menu, document.body) : menu}
      <HelpSupportDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </>
  );
}

/** Signing out takes this device's kept copies of Home with it. */
function forgetKeptHome() {
  try {
    const storage = globalThis.localStorage;
    for (let i = storage.length - 1; i >= 0; i -= 1) {
      const key = storage.key(i);
      if (key?.startsWith("walkthru.home.")) storage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing kept.
  }
}
