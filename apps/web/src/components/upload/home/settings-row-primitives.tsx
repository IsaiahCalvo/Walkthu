"use client";

import type { ReactNode } from "react";

/**
 * Survey's Settings rows (AccountSettings.css, KAL-907): the shapes General
 * is built from, so Walkthru's General reads row for row as Survey's.
 */

/** Survey's .account-section-head: the heading with a button at its right. */
export function SettingsSectionHead({ title, id, children }: { title: string; id?: string; children?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-3" data-settings-section-head="">
      <h3 id={id} className="m-0 text-[15px] font-bold [line-height:normal] tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
        {title}
      </h3>
      {children}
    </div>
  );
}

/** Survey's .account-section: a line under each section but the last. A
 * `joined` one runs on into the next heading, with room but no line. */
export function SettingsSection({ title, labelId, joined = false, children }: { title: string; labelId: string; joined?: boolean; children: ReactNode }) {
  return (
    <section
      aria-labelledby={labelId}
      className={joined ? "mb-7" : "mb-[14px] border-b pb-[14px] last:mb-0 last:border-b-0 last:pb-0"}
      style={{ borderColor: "var(--rule)" }}
    >
      <h3 id={labelId} className="mb-4 text-[15px] font-bold [line-height:normal] tracking-[-0.02em]" style={{ color: "var(--ink)" }}>
        {title}
      </h3>
      {children}
    </section>
  );
}

/**
 * Survey's .account-profile-row: the label in a 120px column, the value
 * beside it, 16px apart on one baseline, 10px above and below, a line
 * between rows.
 */
export function ProfileRow({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div
      className="grid grid-cols-[120px_minmax(0,1fr)] items-baseline gap-4 py-2.5 [&+&]:border-t [&+&]:border-[var(--border)]"
      data-profile-row={label}
    >
      <dt className="text-[12px] font-medium" style={{ color: "var(--text-3)" }}>{label}</dt>
      <dd
        className="m-0 min-w-0 text-[13px] [overflow-wrap:anywhere]"
        style={{ color: value ? "var(--ink)" : "var(--text-3)" }}
        data-empty={value ? undefined : ""}
      >
        <span>{value || "Not set"}</span>
        {hint ? (
          <span className="mt-0.5 block text-[11px]" style={{ color: "var(--text-3)" }}>{hint}</span>
        ) : null}
      </dd>
    </div>
  );
}

/**
 * Survey's .account-pref-row: the setting's name (13px/600) and a line on
 * what it does (12px at 1.45, --text-3) on the left, its control on the
 * right, 16px apart; 18px between rows. `action` rows centre the button on
 * the words (.account-action-row). Beside the slim rail of an upright phone
 * (globals.css, Settings) a button goes under the words (10px), as does any
 * other control too wide to stand beside them.
 */
export function PrefRow({
  title,
  titleId,
  description,
  action = false,
  state,
  children,
  rowKey,
}: {
  title: ReactNode;
  titleId?: string;
  description?: ReactNode;
  action?: boolean;
  /** A word beside the title on how it stands now: On, Off, None. */
  state?: string;
  children?: ReactNode;
  rowKey?: string;
}) {
  return (
    <div
      className={`flex justify-between gap-x-4 gap-y-2.5 [&+&]:mt-[18px] ${action ? "items-center" : "flex-wrap items-start"}`}
      data-pref-row={rowKey ?? (typeof title === "string" ? title : undefined)}
      data-pref-action={action ? "" : undefined}
    >
      <div className="min-w-0 flex-[1_1_220px]">
        <div id={titleId} className="mb-0.5 text-[13px] font-semibold" style={{ color: "var(--ink)" }}>
          {title}
          {state ? (
            <span data-pref-state="" className="ml-2 rounded-[4px] bg-[var(--surface-3)] px-1.5 py-px text-[11px] font-medium text-[var(--text-2)]">{state}</span>
          ) : null}
        </div>
        {description ? (
          <p className="m-0 text-[12px] leading-[1.45]" style={{ color: "var(--text-3)" }}>
            {description}
          </p>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/** Survey's account-btn-secondary account-btn-sm: 28px, 4px 12px, 12px/500
 * words, a strong line on nothing; hover lightens; 44px on a touch screen. */
export const SETTINGS_BUTTON_SM =
  "inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--border-strong)] bg-transparent px-3 py-1 text-[12px] font-medium leading-[1.2] text-[var(--ink)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:hover:bg-[var(--hover-ground)] enabled:active:bg-[var(--pressed-ground)] enabled:active:duration-0 disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] pointer-coarse:min-h-[44px] phone:min-h-[44px]";

/** The same button for a link, which is never "enabled". */
export const SETTINGS_LINK_SM =
  "inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--border-strong)] bg-transparent px-3 py-1 text-[12px] font-medium leading-[1.2] text-[var(--ink)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] hover:bg-[var(--hover-ground)] active:bg-[var(--pressed-ground)] active:duration-0 pointer-coarse:min-h-[44px] phone:min-h-[44px]";

/** Survey's account-btn-danger account-btn-sm (KAL-851): 28px, 12px
 * semibold red words on the soft red, a red line, 28% red on hover, 40%
 * pressed, at once (KAL-925). */
export const SETTINGS_DANGER_SM =
  "inline-flex min-h-7 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[var(--destructive)] bg-[var(--danger-soft)] px-3 py-1 text-[12px] font-semibold leading-[1.2] text-[var(--danger-text)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:hover:bg-[var(--danger-soft-hover)] enabled:active:bg-[var(--danger-soft-pressed)] enabled:active:duration-0 disabled:cursor-not-allowed disabled:border-[var(--border-1)] disabled:bg-transparent disabled:text-[var(--disabled-ink)] pointer-coarse:min-h-[44px] phone:min-h-[44px]";

/** Survey's account-btn-primary and account-btn-secondary (the edit form's
 * Save changes and Cancel): 8px 16px, 13px words, 6px corners. */
export const SETTINGS_BUTTON_PRIMARY =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[6px] border border-transparent bg-[var(--accent)] px-4 py-2 text-[13px] font-semibold leading-[1.2] text-[var(--on-accent)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:active:duration-0 disabled:cursor-not-allowed disabled:border-[var(--border-1)] disabled:bg-[var(--bg-elev-1)] disabled:text-[var(--disabled-ink)] pointer-coarse:min-h-[44px] phone:min-h-[44px]";
export const SETTINGS_BUTTON =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[6px] border border-[var(--border-strong)] bg-transparent px-4 py-2 text-[13px] font-medium leading-[1.2] text-[var(--ink)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] enabled:hover:bg-[var(--hover-ground)] enabled:active:bg-[var(--pressed-ground)] enabled:active:duration-0 disabled:cursor-not-allowed disabled:text-[var(--disabled-ink)] pointer-coarse:min-h-[44px] phone:min-h-[44px]";

/** Survey's Settings switch at the right of a row (.switch-track in
 * globals.css), named by the row's title. Its 44px on a touch screen reach
 * up past the row, so the track stays level with the title. */
export function PrefSwitch({ checked, onChange, labelledBy }: { checked: boolean; onChange: (v: boolean) => void; labelledBy: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      data-plain-states=""
      onClick={() => onChange(!checked)}
      className="switch-row touch-hit group relative inline-flex w-11 shrink-0 items-center justify-end phone:-mt-3 phone:min-h-[44px]"
    >
      <span aria-hidden="true" className="switch-track" />
    </button>
  );
}

/** A setting that didn't save, in words under its rows. */
export function PrefError({ children }: { children: string }) {
  return (
    <p role="alert" className="pt-3 text-[12px] leading-[1.45]" style={{ color: "var(--danger-text)" }}>
      Couldn’t save: {children}
    </p>
  );
}
