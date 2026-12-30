"use client";

import { useEffect, useRef, useState } from "react";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { UserPreferences } from "@/lib/user-preferences";
import type { SettingsUser } from "./home-types";
import { ConnectedServices, GuestServices } from "./connected-services";
import { AccountSection } from "./settings-account-section";
import { AnnotationsSection } from "./settings-annotations-section";
import { AppearanceBlock, AppearanceSection } from "./settings-appearance-section";
import { SETTINGS_BUTTON_SM, SettingsSection as SettingsBlock } from "./settings-row-primitives";
import { CaptureAudioSection } from "./settings-capture-section";
import { CrashReportsSection } from "./settings-crash-section";
import { EnterpriseWorkspaceSection } from "./settings-enterprise-workspace-section";
import { ManageAccountSection } from "./settings-manage-account-section";
import { PrivacySection } from "./settings-privacy-section";
import { useDialogFocus } from "@/lib/dialog-focus";
import { HomeIcon } from "./home-icons";

// ───────────────────────────────────────────────────────────────────────────
// Settings
// ───────────────────────────────────────────────────────────────────────────

// Only sections with something in them are listed: Sharing defaults sit in
// Account, and the empty "Coming soon" pages (Sharing defaults, Mobile sync,
// Notifications) read as unfinished, so they come back when they have settings.
// Names and order follow Survey's Settings: General first (Profile,
// Appearance, then the account itself), the app's own tool settings next,
// Subscription after them.
// Connected services sits where Survey has it, before Subscription (KAL-917).
// Company, Crash reports and Privacy follow it as in Survey (KAL-1001);
// Company shows only to someone in one.
export type SettingsSection =
  | "general" | "annotations" | "nodes" | "capture" | "connected"
  | "subscription" | "company" | "crash-reports" | "privacy";

// The strip's edge fade (globals.css, Settings): a picked section stays clear of it.
const TAB_STRIP_FADE_PX = 64;

export function SettingsView({
  user: openedUser,
  onSignIn,
  workspace,
  section: controlledSection,
  onSectionChange,
  onWorkspaceChanged,
  onClose,
  leaving = false,
}: {
  /** Closing: it fades out over the dialog exit time (Survey's). */
  leaving?: boolean;
  /** Null with no account: what this device keeps, and Sign in (KAL-1001). */
  user: SettingsUser | null;
  onSignIn?: () => void;
  workspace: OrganizationWorkspace | null;
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
  onWorkspaceChanged?: () => Promise<void> | void;
  /** Closes the dialog (×, Escape or a click on the scrim). */
  onClose?: () => void;
}) {
  // What was picked since Settings opened, so a section you come back to shows it.
  const [savedPreferences, setSavedPreferences] = useState<UserPreferences | null>(null);
  const user = savedPreferences && openedUser ? { ...openedUser, preferences: savedPreferences } : openedUser;
  const [internalSection, setInternalSection] = useState<SettingsSection>("general");
  const asked = controlledSection ?? internalSection;
  // Removed from the Company while its page was open: back to Subscription.
  const section = asked === "company" && !workspace ? "subscription" : asked;
  const setSection = (next: SettingsSection) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };

  const sections: Array<{ id: SettingsSection; label: string }> = [
    { id: "general", label: "General" },
    { id: "annotations", label: "Annotations" },
    // Nodes, Capture & Audio and Subscription are kept with an account.
    ...(user ? [
      { id: "nodes" as const, label: "Nodes" },
      { id: "capture" as const, label: "Capture & Audio" },
    ] : []),
    { id: "connected", label: "Connected services" },
    ...(user ? [{ id: "subscription" as const, label: "Subscription" }] : []),
    ...(workspace ? [{ id: "company" as const, label: "Company" }] : []),
    { id: "crash-reports", label: "Crash reports" },
    { id: "privacy", label: "Privacy" },
  ];
  const currentLabel = sections.find((s) => s.id === section)?.label ?? "";

  const closeRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // Survey's useFocusTrap: Tab stays inside, focus goes back on close.
  const keepFocus = useDialogFocus(cardRef);
  // The parent passes a fresh onClose each render; read it through a ref so a
  // re-render never pulls focus back to the × (or re-adds the key listener).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const hasClose = Boolean(onClose) && !leaving;
  useEffect(() => {
    if (!hasClose) return;
    // The card stays put while it fades out, so the node now is the node then.
    const card = cardRef.current;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      // Closed: the menu row that opened Settings is gone, so focus goes back
      // to your picture, as in Survey. Only when focus was left on nothing,
      // so a StrictMode re-run (the dialog still up) leaves it on the ×.
      const active = document.activeElement;
      if (active && active !== document.body && !card?.contains(active)) return;
      document.querySelector<HTMLElement>('button[aria-label="Open account menu"]')?.focus({ preventScroll: true });
    };
  }, [hasClose]);
  const pressedScrim = useRef(false);

  // On a phone the sections scroll sideways, and the picked one may sit past
  // the edge: it slides into view (Survey's settingsTabStrip.js).
  const stripRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef<string | null>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const picked = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    const glide = shownRef.current !== null && shownRef.current !== section;
    shownRef.current = section;
    if (!strip || !picked || strip.scrollWidth <= strip.clientWidth) return;
    const from = picked.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    const max = strip.scrollWidth - strip.clientWidth;
    const first = from - TAB_STRIP_FADE_PX;
    const last = from + picked.offsetWidth + TAB_STRIP_FADE_PX - strip.clientWidth;
    const to = Math.min(max, Math.max(0, first < strip.scrollLeft ? first : Math.max(last, strip.scrollLeft)));
    if (to === strip.scrollLeft) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (glide && !still) strip.scrollTo({ left: to, behavior: "smooth" });
    else strip.scrollLeft = to;
  }, [section]);

  // Survey's Settings shell (AccountSettings.css, KAL-907 round 5): the dim
  // with no blur, a 900px card on --surface-1 at min(760px, 90vh) that grows
  // in from 0.98 and fades back to it when it closes; a 14px 18px head on
  // --surface-2 with the 18px/700 title and the 24px ×; a 200px tab column
  // on --surface-0 (12px 8px, plain 12.5px/500 tabs); each section 18px 24px.
  return (
    <div
      className={`fixed inset-0 z-[120] flex items-center justify-center bg-[var(--scrim)] p-5 [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)] phone:p-0 ${leaving ? "[animation:wt-scrim-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]! pointer-events-none" : ""}`}
      data-plain-states=""
      data-settings-scrim=""
      {...(leaving ? { inert: true, "aria-hidden": true } : {})}
      onPointerDown={(event) => {
        pressedScrim.current = event.target === event.currentTarget;
        // Stop the browser's own focus step to the scrim's spot (nothing).
        if (pressedScrim.current) event.preventDefault();
      }}
      // Survey closes on the click (the release), not the press.
      onClick={(event) => {
        const scrim = pressedScrim.current && event.target === event.currentTarget;
        pressedScrim.current = false;
        if (scrim) onClose?.();
      }}
    >
      <div
        ref={cardRef}
        role="dialog"
        data-own-letter-spacing=""
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        onKeyDown={keepFocus}
        className={`flex h-[min(760px,90vh)] max-h-[90vh] w-[95%] max-w-[900px] flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-1)] [line-height:normal] text-[var(--ink)] shadow-[var(--shadow-dialog)] [animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)] phone:h-[100dvh] phone:max-h-[100dvh] phone:w-full phone:rounded-none phone:border-0 ${leaving ? "[animation:wt-dialog-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]!" : ""}`}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface-2)] px-[18px] py-[14px]">
          <h1 id="settings-dialog-title" className="text-[18px] font-bold tracking-[-0.03em] text-[var(--ink)]">Settings</h1>
          {onClose ? (
            // Survey's .account-settings-close: 24px, a 13px glyph in --text-3
            // that brightens on hover and shrinks to 88% on a press; no box.
            <button ref={closeRef} type="button" aria-label="Close settings" data-plain-states="" onClick={onClose}
              className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--text-3)] hover:text-[var(--ink)] active:text-[var(--ink)] [&>svg]:transition-transform [&>svg]:duration-100 active:[&>svg]:scale-[0.88] active:[&>svg]:duration-0 pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 relative">
              <HomeIcon name="close" size={13} style={{ width: 13, height: 13 }} />
            </button>
          ) : null}
        </header>
      <div className="grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)] compact:grid-cols-1 compact:grid-rows-[auto_minmax(0,1fr)]">
        <aside
          aria-label="Settings navigation"
          className="border-r bg-[var(--surface-0)] phone:bg-[var(--paper)] compact:border-b compact:border-r-0"
          style={{ borderColor: "var(--border)" }}
        >
          {/* On a phone, and in a window too narrow for the side column (Walkthru
              #1094), the sections scroll sideways in one row, as Home's menu does. */}
          <div ref={stripRef} role="tablist" aria-orientation="vertical" aria-label="Settings sections" className="sticky top-0 grid gap-0.5 px-2 py-3 compact:static compact:flex compact:overflow-x-auto compact:[scrollbar-width:none]">
            {sections.map((s) => {
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? "page" : undefined}
                  data-plain-states=""
                  onClick={() => {
                    if (s.id !== section) setSection(s.id);
                  }}
                  // Survey's .account-sidebar-btn: 8px 10px, 12.5px/500 in
                  // --text-3; hover --hover and full ink; picked --surface-3.
                  className={`flex items-center truncate whitespace-nowrap rounded-[6px] px-2.5 py-2 text-left text-[12.5px] font-medium [line-height:normal] transition-[background-color,color] duration-[var(--motion-state)] ease-[var(--ease-state)] pointer-coarse:min-h-[44px] compact:shrink-0 phone:min-h-[44px] ${
                    active
                      ? "cursor-default bg-[var(--surface-3)] text-[var(--ink)] active:bg-[var(--pressed-2)] active:duration-0"
                      : "cursor-pointer text-[var(--text-3)] hover:bg-[var(--hover-ground)] hover:text-[var(--ink)] active:bg-[var(--pressed-ground)] active:duration-0"
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </aside>

        <main
          role="tabpanel"
          aria-label={currentLabel}
          className="min-h-0 min-w-0 overflow-y-auto bg-[var(--surface-1)] px-6 py-[18px] phone:bg-[var(--paper)]"
          data-surface="settings"
          data-surface-current=""
        >
          <h2 className="sr-only">{currentLabel}</h2>
          {!user ? (
            <GuestSection section={section} onSignIn={onSignIn} />
          ) : section === "general" ? (
            <AccountSection user={user} onPreferences={setSavedPreferences} />
          ) : section === "annotations" ? (
            <AnnotationsSection />
          ) : section === "connected" ? (
            <ConnectedServices email={user.email ?? ""} />
          ) : section === "nodes" ? (
            <AppearanceSection user={user} onPreferences={setSavedPreferences} />
          ) : section === "subscription" ? (
            <ManageAccountSection
              user={user}
              workspace={workspace}
            />
          ) : section === "company" && workspace ? (
            <EnterpriseWorkspaceSection workspace={workspace} onWorkspaceChanged={onWorkspaceChanged} />
          ) : section === "crash-reports" ? (
            <CrashReportsSection />
          ) : section === "privacy" ? (
            <PrivacySection />
          ) : (
            <CaptureAudioSection user={user} onPreferences={setSavedPreferences} />
          )}
        </main>
      </div>
      </div>
    </div>
  );
}

/** Survey's Settings with no account: General asks to sign in and keeps
 * Appearance, and the rest is what this device keeps by itself. */
function GuestSection({ section, onSignIn }: { section: SettingsSection; onSignIn?: () => void }) {
  if (section === "annotations") return <AnnotationsSection />;
  if (section === "connected") return <GuestServices onSignIn={onSignIn} />;
  if (section === "crash-reports") return <CrashReportsSection />;
  if (section === "privacy") return <PrivacySection />;
  return (
    <>
      <SettingsBlock title="Profile" labelId="settings-guest-profile-heading">
        <div className="flex items-center justify-between gap-4 py-1">
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-[var(--ink)]">Not signed in</span>
            <span className="mt-0.5 block text-[12px] leading-[1.45] text-[var(--text-3)]">
              Sign in with your Kal Voe account to keep your work online and share it.
            </span>
          </span>
          <button type="button" className={`${SETTINGS_BUTTON_SM} shrink-0`} onClick={onSignIn}>Sign in</button>
        </div>
      </SettingsBlock>
      <AppearanceBlock />
    </>
  );
}
