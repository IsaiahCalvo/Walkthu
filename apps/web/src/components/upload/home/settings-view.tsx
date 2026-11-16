"use client";

import { useState } from "react";
import type { OrganizationWorkspace } from "@/lib/organizations";
import type { SettingsUser } from "./home-types";
import { AccountSection } from "./settings-account-section";
import { AppearanceSection } from "./settings-appearance-section";
import { CaptureAudioSection } from "./settings-capture-section";
import { ManageAccountSection } from "./settings-manage-account-section";

// ───────────────────────────────────────────────────────────────────────────
// Settings
// ───────────────────────────────────────────────────────────────────────────

type SettingsSection =
  | "account"
  | "appearance"
  | "manage-account"
  | "sharing"
  | "capture"
  | "mobile"
  | "notifications";

export function SettingsView({
  user,
  workspace,
}: {
  user: SettingsUser;
  workspace: OrganizationWorkspace | null;
}) {
  const [section, setSection] = useState<SettingsSection>("account");

  const sections: Array<{ id: SettingsSection; label: string }> = [
    { id: "account", label: "Account" },
    { id: "appearance", label: "Appearance" },
    { id: "manage-account", label: "Manage Account" },
    { id: "sharing", label: "Sharing defaults" },
    { id: "capture", label: "Capture & Audio" },
    { id: "mobile", label: "Mobile sync" },
    { id: "notifications", label: "Notifications" },
  ];
  const currentLabel = sections.find((s) => s.id === section)?.label ?? "";

  return (
    <div className="mx-auto grid w-full max-w-[1180px] grid-cols-[240px_1fr] max-lg:grid-cols-[176px_1fr] max-sm:grid-cols-1">
      <aside
        aria-label="Settings navigation"
        className="border-r max-sm:border-b max-sm:border-r-0"
        style={{ borderColor: "var(--rule)" }}
      >
        <div className="sticky top-0 py-14 pr-6 max-lg:py-8 max-lg:pr-3 max-sm:static max-sm:py-2 max-sm:pr-0">
          <p
            className="mb-4 px-4 font-mono text-[10.5px] uppercase tracking-[0.18em] max-sm:hidden"
            style={{ color: "var(--ink-quiet)" }}
          >
            Settings
          </p>
          {/* On a phone the sections scroll sideways in one row. */}
          <div className="grid max-sm:flex max-sm:overflow-x-auto max-sm:px-2 max-sm:[scrollbar-width:none]">
            {sections.map((s) => {
              const active = section === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSection(s.id)}
                  className="text-left text-[13.5px] transition-colors max-sm:shrink-0 max-sm:whitespace-nowrap"
                  style={{
                    padding: "9px 16px",
                    borderLeft: active
                      ? "2px solid var(--ink)"
                      : "2px solid transparent",
                    color: active ? "var(--ink)" : "var(--ink-muted)",
                    fontWeight: active ? 500 : 400,
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      <main className="min-w-0 max-w-[760px] px-14 py-14 max-lg:px-8 max-lg:py-8 max-sm:px-4 max-sm:py-6">
        <p
          className="font-mono text-[11px] uppercase tracking-[0.18em]"
          style={{ color: "var(--ink-quiet)" }}
        >
          Settings · {currentLabel}
        </p>
        <h1
          className="mb-3 mt-3 text-[44px] font-medium leading-[1.05] tracking-[-0.02em] max-sm:text-[32px] [@media(max-height:500px)]:text-[28px]"
          style={{ color: "var(--ink)" }}
        >
          {currentLabel}
        </h1>

        {section === "account" ? (
          <AccountSection user={user} />
        ) : section === "appearance" ? (
          <AppearanceSection user={user} />
        ) : section === "manage-account" ? (
          <ManageAccountSection user={user} workspace={workspace} />
        ) : section === "capture" ? (
          <CaptureAudioSection user={user} />
        ) : (
          <PlaceholderSection label={currentLabel} />
        )}
      </main>
    </div>
  );
}

function PlaceholderSection({ label }: { label: string }) {
  return (
    <>
      <p
        className="mb-12 max-w-[56ch] text-[16px] leading-[1.5]"
        style={{ color: "var(--ink-muted)" }}
      >
        {label} settings will live here.
      </p>
      <div
        className="rounded-[2px] border border-dashed py-16 text-center text-[14px]"
        style={{
          borderColor: "var(--rule-strong)",
          color: "var(--ink-muted)",
        }}
      >
        Coming soon.
      </div>
    </>
  );
}
