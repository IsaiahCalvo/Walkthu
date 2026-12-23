"use client";

import type { KeyboardEvent, ReactNode } from "react";
import { buttonClass, FIELD, SELECT_FIELD } from "./home-control-classes";

export function SettingsBlock({
  title,
  sub,
  tone,
  showTopBorder: _showTopBorder = true,
  children,
}: {
  title: string;
  sub?: string;
  tone?: "danger";
  showTopBorder?: boolean;
  children: ReactNode;
}) {
  return (
    // Survey's .account-section: a line under each section but the last,
    // 14px either side of it; its h3 15px/700 at -0.02em (KAL-907 round 5).
    <section
      className={`mb-[14px] border-b pb-[14px] last:mb-0 last:border-b-0 last:pb-0`}
      style={{ borderColor: "var(--rule)" }}
    >
      <h3
        className="mb-4 text-[15px] font-bold leading-[1.3] tracking-[-0.02em]"
        style={{ color: tone === "danger" ? "var(--danger-text)" : "var(--ink)" }}
      >
        {title}
      </h3>
      {sub ? (
        // Survey's .account-section-description: 12.5px at 1.5 in --text-3,
        // pulled 8px up under the heading, 16px above what follows.
        <p
          className="-mt-2 mb-4 max-w-[60ch] text-[12.5px] leading-[1.5]"
          style={{ color: "var(--text-3)" }}
        >
          {sub}
        </p>
      ) : null}
      {children}
    </section>
  );
}

export function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  // Survey's field: a 12px label over its control, the hint beside it.
  return (
    <div className="py-2.5">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-[12px] leading-[1.4]">
        <span className="font-semibold" style={{ color: "var(--ink)" }}>
          {label}
        </span>
        {hint ? <span style={{ color: "var(--ink-muted)" }}>{hint}</span> : null}
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

export function FieldDesc({ children }: { children: ReactNode }) {
  return (
    <span
      className="text-[12px] leading-[1.5]"
      style={{ color: "var(--ink-muted)" }}
    >
      {children}
    </span>
  );
}

export function TextInput({
  value,
  onChange,
  type = "text",
  placeholder,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "email";
  placeholder?: string;
  readOnly?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      readOnly={readOnly}
      className={`h-[34px] w-full max-w-[480px] rounded-[6px] px-2.5 text-[13px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] phone:h-auto phone:min-h-[44px] ${FIELD}`}
      style={{
        background: "var(--bg-elev-1)",
        color: readOnly ? "var(--ink-muted)" : "var(--ink)",
        cursor: readOnly ? "default" : "text",
      }}
    />
  );
}

export function SelectInput({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-[34px] w-full max-w-[480px] rounded-[6px] px-2 text-[13px] pointer-coarse:h-auto pointer-coarse:min-h-[44px] phone:h-auto phone:min-h-[44px] ${SELECT_FIELD}`}
      style={{
        backgroundColor: "var(--bg-elev-1)",
        color: "var(--ink)",
      }}
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

const PICK_KEYS: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/** Survey's radioGroupKeys: arrows, Home and End move between the picks (and
 * wrap); Enter and Space pick the focused one. */
function movePickFocus(event: KeyboardEvent<HTMLElement>) {
  const picks = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')].filter((pick) => !pick.disabled);
  const at = picks.findIndex((pick) => pick === document.activeElement);
  if (at < 0) return;
  let next: number;
  if (event.key in PICK_KEYS) next = (at + PICK_KEYS[event.key] + picks.length) % picks.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = picks.length - 1;
  else return;
  event.preventDefault();
  picks[next].focus();
}

export function Segment<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  label,
  labelledBy,
  fill = false,
  disabled = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ id: T; label: string }>;
  /** sm: Survey's ButtonGroup size="sm" (26px picks of 11px words), the
   * compact control at the right of a Settings row. */
  size?: "sm" | "md";
  /** Names the group when no title on screen does. */
  label?: string;
  /** The row title that names the group. */
  labelledBy?: string;
  /** Stretches the row across its column with equal picks. */
  fill?: boolean;
  disabled?: boolean;
}) {
  const chosen = options.some((option) => option.id === value);
  const pick =
    size === "sm"
      ? "min-h-[26px] px-2.5 text-[11px]"
      : "min-h-8 px-3 text-[13px]";
  // Survey's ButtonGroup (KAL-810): one line round the row on the panel,
  // a line between picks, 32px picks of 13px words. The chosen pick is
  // raised-2 with heading ink at 600; the others hover and press with the
  // state tints (suite rules). w-fit: the field column is a flex column,
  // which would stretch the row and leave a wide empty cell. On a phone the
  // md row takes the full width; a label always stays on one line ("24 h"
  // never breaks in two), and a row too long for the screen scrolls.
  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      onKeyDown={movePickFocus}
      data-segment-size={size}
      className={`${fill ? "flex w-full" : "inline-flex w-fit"} max-w-full shrink-0 self-start overflow-hidden rounded-[6px] phone:overflow-x-auto phone:[scrollbar-width:none] ${size === "sm" ? "" : "phone:flex phone:w-full"}`}
      style={{
        background: "var(--bg-elev-1)",
        border: "1px solid var(--border-1)",
      }}
    >
      {options.map((o, i) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active || (!chosen && i === 0) ? 0 : -1}
            disabled={disabled}
            onClick={() => { if (!active) onChange(o.id); }}
            className={`${pick} ${fill ? "min-w-0 flex-[1_1_0]" : ""} whitespace-nowrap leading-[1.2] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:min-h-[44px] phone:flex-[1_0_auto] phone:px-2.5 phone:text-center ${
              active
                ? "cursor-default bg-[var(--bg-elev-3)] font-semibold text-[var(--text-primary)]"
                : "cursor-pointer font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
            style={{
              borderRight:
                i < options.length - 1 ? "1px solid var(--border-1)" : "0",
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  // Survey's Settings switch (KAL-810): a 36x20 track, raised-2 with an
  // edge line when off, coral when on; the knob is the heading ink, then the
  // words-on-coral ink. Hover and press sit on the track, never the row
  // (data-plain-states), as in Survey. The look is .switch-track in globals.css.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-plain-states=""
      onClick={() => onChange(!checked)}
      className="switch-row group inline-flex items-center gap-3 text-left pointer-coarse:min-h-[44px] phone:min-h-[44px]"
    >
      <span aria-hidden="true" className="switch-track" />
      <span className="text-[13px]" style={{ color: "var(--ink)" }}>
        {label}
      </span>
    </button>
  );
}

export function SessionRow({
  device,
  meta,
  when,
  current = false,
  onRevoke,
}: {
  device: string;
  meta: string;
  when: string;
  current?: boolean;
  onRevoke?: () => void;
}) {
  return (
    <div
      className="grid items-center gap-4 py-3.5"
      style={{
        gridTemplateColumns: "minmax(0, 1fr) auto auto",
        borderBottom: "1px solid var(--rule)",
      }}
    >
      <div className="min-w-0">
        <div
          className="text-[13px] font-semibold"
          style={{ color: "var(--ink)" }}
        >
          {device}
        </div>
        <div
          className="mt-1 break-words text-[12px]"
          style={{ color: "var(--ink-quiet)" }}
        >
          {meta}
        </div>
      </div>
      {current ? (
        <span
          className="text-[12px]"
          style={{ color: "var(--accent)" }}
        >
          This device
        </span>
      ) : (
        <button
          type="button"
          onClick={onRevoke}
          className={buttonClass("ghost", "sm")}
        >
          Revoke
        </button>
      )}
      <span
        className="text-[12px]"
        style={{ color: "var(--ink-muted)" }}
      >
        {when}
      </span>
    </div>
  );
}
