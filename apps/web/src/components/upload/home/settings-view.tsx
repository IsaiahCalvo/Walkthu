"use client";

import { useEffect, useRef, useState } from "react";
import { swapSurface } from "@/lib/surface-swap";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { SettingsUser } from "./home-types";
import { ConnectedServices } from "./connected-services";
import { AccountSection } from "./settings-account-section";
import { AppearanceSection } from "./settings-appearance-section";
import { CaptureAudioSection } from "./settings-capture-section";
import { ManageAccountSection } from "./settings-manage-account-section";
import { PICK_OFF, PICK_ON } from "./home-control-classes";
import { DIALOG_CARD, DIALOG_CLOSE, DIALOG_SCRIM } from "@/components/dialog-look";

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
export type SettingsSection = "general" | "nodes" | "capture" | "connected" | "subscription";

export function SettingsView({
  user,
  workspace,
  section: controlledSection,
  onSectionChange,
  onWorkspaceChanged,
  onClose,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
  onWorkspaceChanged?: () => Promise<void> | void;
  /** Closes the dialog (×, Escape or a click on the scrim). */
  onClose?: () => void;
}) {
  const [internalSection, setInternalSection] = useState<SettingsSection>("general");
  const section = controlledSection ?? internalSection;
  const setSection = (next: SettingsSection) => {
    setInternalSection(next);
    onSectionChange?.(next);
  };

  const sections: Array<{ id: SettingsSection; label: string }> = [
    { id: "general", label: "General" },
    { id: "nodes", label: "Nodes" },
    { id: "capture", label: "Capture & Audio" },
    { id: "connected", label: "Connected services" },
    { id: "subscription", label: "Subscription" },
  ];
  const currentLabel = sections.find((s) => s.id === section)?.label ?? "";

  const closeRef = useRef<HTMLButtonElement>(null);
  // The parent passes a fresh onClose each render; read it through a ref so a
  // re-render never pulls focus back to the × (or re-adds the key listener).
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const hasClose = Boolean(onClose);
  useEffect(() => {
    if (!hasClose) return;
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
      if (active && active !== document.body) return;
      document.querySelector<HTMLElement>('button[aria-label="Account menu"]')?.focus({ preventScroll: true });
    };
  }, [hasClose]);

  // Survey's Settings (KAL-789, KAL-917): a dialog over Home titled Settings,
  // with an × at the top right, the sections listed on the left in 32px rows
  // of 13px words, and each section on the right.
  return (
    <div
      className={`${DIALOG_SCRIM} z-[120] phone:px-0`}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        // Stop the browser's own mousedown focus step, which would move focus
        // to the scrim's spot (nothing) after it was handed back to your picture.
        event.preventDefault();
        onClose?.();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-dialog-title"
        className={`${DIALOG_CARD} flex h-[min(760px,calc(100dvh-140px))] max-w-[900px] flex-col phone:h-[100dvh] phone:rounded-none phone:border-0`}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-[var(--rule)] px-[18px] py-4">
          <h1 id="settings-dialog-title" className="text-[18px] font-bold tracking-[-0.015em] text-[var(--ink)]">Settings</h1>
          {onClose ? (
            <button ref={closeRef} type="button" aria-label="Close settings" className={DIALOG_CLOSE} onClick={onClose}>
              <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            </button>
          ) : null}
        </header>
      <div className="grid min-h-0 flex-1 grid-cols-[200px_minmax(0,1fr)] compact:grid-cols-1 compact:grid-rows-[auto_minmax(0,1fr)]">
        <aside
          aria-label="Settings navigation"
          className="border-r compact:border-b compact:border-r-0"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* On a phone, and in a window too narrow for the side column (Walkthru
              #1094), the sections scroll sideways in one row, as Home's menu does. */}
          <div className="sticky top-0 grid gap-0.5 p-2 compact:static compact:flex compact:overflow-x-auto compact:[scrollbar-width:none]">
            {sections.map((s) => {
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    if (s.id !== section) swapSurface("settings", () => setSection(s.id));
                  }}
                  className={`flex h-8 items-center rounded-[6px] px-2.5 text-left text-[13px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] compact:shrink-0 compact:whitespace-nowrap phone:h-auto phone:min-h-[44px] ${
                    active ? PICK_ON : PICK_OFF
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </aside>

        <main
          className="min-h-0 min-w-0 overflow-y-auto px-6 py-5 compact:px-4"
          data-surface="settings"
          data-surface-current=""
        >
          <h2 className="sr-only">{currentLabel}</h2>
          {section === "general" ? (
            <AccountSection user={user} />
          ) : section === "connected" ? (
            <ConnectedServices email={user.email ?? ""} />
          ) : section === "nodes" ? (
            <AppearanceSection user={user} />
          ) : section === "subscription" ? (
            <ManageAccountSection
              user={user}
              workspace={workspace}
              onWorkspaceChanged={onWorkspaceChanged}
            />
          ) : (
            <CaptureAudioSection user={user} />
          )}
        </main>
      </div>
      </div>
    </div>
  );
}
