"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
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
import type { SettingsSection } from "./settings-section-from";
import { SecuritySection } from "./settings-security-section";
import { SyncSection } from "./settings-sync-section";
import { useDialogFocus } from "@/lib/dialog-focus";
import { NodeToolIcon } from "@/components/ui/node-tool-icon";
import { SuiteIcon } from "@/components/ui/suite-icon";
import { settingsSectionAsked, settingsSectionByKey, settingsSections } from "@/vendor/survey-home/settingsSections.js";
import {
  iconAnnotations, iconCreditCard, iconFormatHyperlink, iconLock, iconMic, iconSettings, iconShieldCheck, iconSync, iconUsers,
} from "@/vendor/survey-look/suiteIcons";
import { HomeIcon } from "./home-icons";

// ───────────────────────────────────────────────────────────────────────────
// Settings
// ───────────────────────────────────────────────────────────────────────────

const ICONS = {
  settings: iconSettings, shieldCheck: iconShieldCheck, annotations: iconAnnotations, mic: iconMic, formatHyperlink: iconFormatHyperlink,
  sync: iconSync, creditCard: iconCreditCard, users: iconUsers, lock: iconLock,
};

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
  const sections = settingsSections("walkthru", { signedIn: Boolean(user), company: Boolean(workspace) });
  // Removed from the Company while its page was open: back to Subscription.
  const section = settingsSectionAsked(asked === "company" && !workspace ? "subscription" : asked, sections);
  const setSection = (next: SettingsSection) => {
    if (next === section) return;
    setInternalSection(next);
    onSectionChange?.(next);
  };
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

  const railRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  // A new section starts at its top, not where the last one was scrolled to.
  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [section]);
  const moveByKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = settingsSectionByKey(event.key, section, sections);
    if (!next) return;
    event.preventDefault();
    setSection(next);
    railRef.current?.querySelector<HTMLElement>(`[data-settings-section="${next}"]`)?.focus();
  };

  // Survey's Settings shell (AccountSettings.css, KAL-907 round 5): the dim
  // with no blur, a 900px card on --surface-1 at min(760px, 90vh) that grows
  // in from 0.98 and fades back to it when it closes; a 14px 18px head on
  // --surface-2 with the 18px/700 title and the 24px ×; every section down the
  // left at every size (settingsRail.css, KAL-1088); each page 18px 24px.
  return (
    <div
      className={`fixed inset-0 z-[120] flex items-center justify-center bg-[var(--scrim)] p-5 [animation:wt-scrim-in_var(--motion-dialog)_var(--ease-out)] compact:p-0 ${leaving ? "[animation:wt-scrim-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]! pointer-events-none" : ""}`}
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
        className={`flex h-[min(760px,90vh)] max-h-[90vh] w-[95%] max-w-[900px] flex-col overflow-hidden rounded-[10px] border border-[var(--border)] bg-[var(--surface-1)] [line-height:normal] text-[var(--ink)] shadow-[var(--shadow-dialog)] [animation:wt-dialog-in_var(--motion-dialog)_var(--ease-out)] compact:h-[100dvh] compact:max-h-[100dvh] compact:w-full compact:rounded-none compact:border-0 ${leaving ? "[animation:wt-dialog-out_var(--motion-dialog-exit)_var(--ease-in)_forwards]!" : ""}`}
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
      <div className="flex min-h-0 flex-1">
        <div ref={railRef} role="tablist" aria-orientation="vertical" aria-label="Settings sections" className="settings-rail" onKeyDown={moveByKey}>
          {sections.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={id === section}
              tabIndex={id === section ? 0 : -1}
              data-settings-section={id}
              data-plain-states=""
              className="settings-rail__item"
              onClick={() => setSection(id)}
            >
              {icon === "node" ? <NodeToolIcon /> : <SuiteIcon icon={ICONS[icon]} />}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <main
          ref={contentRef}
          role="tabpanel"
          aria-label={currentLabel}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-[var(--surface-1)] px-6 py-[18px] compact:bg-[var(--paper)]"
          data-surface="settings"
          data-surface-current=""
        >
          <h2 className="sr-only">{currentLabel}</h2>
          {!user ? (
            <GuestSection section={section} onSignIn={onSignIn} />
          ) : section === "general" ? (
            <AccountSection user={user} onPreferences={setSavedPreferences} />
          ) : section === "security" ? (
            <SecuritySection user={user} onCompanies={() => setSection("connected-services")} />
          ) : section === "sync" ? (
            <SyncSection />
          ) : section === "annotations" ? (
            <AnnotationsSection />
          ) : section === "connected-services" ? (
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
          ) : section === "privacy" ? (
            <PrivacyAndCrashes />
          ) : (
            <CaptureAudioSection user={user} onPreferences={setSavedPreferences} />
          )}
        </main>
      </div>
      </div>
    </div>
  );
}

/** What is sent from here, then what went wrong here: Survey keeps both on one page. */
function PrivacyAndCrashes() {
  return (
    <>
      <PrivacySection />
      <CrashReportsSection />
    </>
  );
}

/** Survey's Settings with no account: General asks to sign in and keeps
 * Appearance, and the rest is what this device keeps by itself. */
function GuestSection({ section, onSignIn }: { section: SettingsSection; onSignIn?: () => void }) {
  if (section === "annotations") return <AnnotationsSection />;
  if (section === "connected-services") return <GuestServices onSignIn={onSignIn} />;
  if (section === "privacy") return <PrivacyAndCrashes />;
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
