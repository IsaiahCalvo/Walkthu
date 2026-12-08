"use client";

import { useState } from "react";
import { swapSurface } from "@/lib/surface-swap";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { SettingsUser } from "./home-types";
import { ConnectedSignInMethods } from "./connected-sign-in-methods";
import { AccountSection } from "./settings-account-section";
import { AppearanceSection } from "./settings-appearance-section";
import { CaptureAudioSection } from "./settings-capture-section";
import { ManageAccountSection } from "./settings-manage-account-section";
import { PAGE_CARD, PAGE_COUNT, PAGE_TITLE, PICK_OFF, PICK_ON } from "./home-control-classes";

// ───────────────────────────────────────────────────────────────────────────
// Settings
// ───────────────────────────────────────────────────────────────────────────

// Only sections with something in them are listed: Sharing defaults sit in
// Account, and the empty "Coming soon" pages (Sharing defaults, Mobile sync,
// Notifications) read as unfinished, so they come back when they have settings.
// Names and order follow Survey's Settings: General first (Profile,
// Appearance, then the account itself), the app's own tool settings next,
// Subscription after them.
export type SettingsSection = "general" | "nodes" | "capture" | "subscription";

export function SettingsView({
  user,
  workspace,
  section: controlledSection,
  onSectionChange,
  onWorkspaceChanged,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
  section?: SettingsSection;
  onSectionChange?: (section: SettingsSection) => void;
  onWorkspaceChanged?: () => Promise<void> | void;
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
    { id: "subscription", label: "Subscription" },
  ];
  const currentLabel = sections.find((s) => s.id === section)?.label ?? "";

  // Survey's Settings (KAL-789): a card with the sections listed on the left
  // in 32px rows of 13px words, and each section's 15px headings on the
  // right. Walkthru keeps it on Home, under its own page head.
  return (
    <div className="flex min-h-full w-full flex-col" style={{ background: "var(--paper-deep)" }}>
      <header className="shrink-0 px-[18px] pb-3 pt-4 max-sm:px-3 max-sm:py-2">
        <h1 className={PAGE_TITLE}>Settings</h1>
        <p className={`mt-2 max-sm:hidden ${PAGE_COUNT}`}>{currentLabel}</p>
      </header>
      <div
        className={`mx-2 mb-2 grid flex-1 grid-cols-[200px_minmax(0,1fr)] overflow-clip max-sm:mx-0 max-sm:mb-0 max-sm:grid-cols-1 max-sm:rounded-none max-sm:border-x-0 ${PAGE_CARD}`}
      >
        <aside
          aria-label="Settings navigation"
          className="border-r max-sm:border-b max-sm:border-r-0"
          style={{ borderColor: "var(--rule)" }}
        >
          {/* On a phone the sections scroll sideways in one row. */}
          <div className="sticky top-0 grid gap-0.5 p-2 max-sm:static max-sm:flex max-sm:overflow-x-auto max-sm:[scrollbar-width:none]">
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
                  className={`flex h-8 items-center rounded-[6px] px-2.5 text-left text-[13px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] max-sm:shrink-0 max-sm:whitespace-nowrap max-md:h-auto max-md:min-h-[44px] ${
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
          className="min-w-0 max-w-[760px] px-6 py-5 max-sm:px-4"
          data-surface="settings"
          data-surface-current=""
        >
          <h2 className="sr-only">{currentLabel}</h2>
          {section === "general" ? (
            <AccountSection user={user}>
              <ConnectedSignInMethods />
            </AccountSection>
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
  );
}
