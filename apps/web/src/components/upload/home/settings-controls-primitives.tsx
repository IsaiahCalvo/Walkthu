"use client";

import type { KeyboardEvent, ReactNode } from "react";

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
  options: ReadonlyArray<{ id: T; label: ReactNode; ariaLabel?: string; disabled?: boolean }>;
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
            aria-label={o.ariaLabel}
            aria-checked={active}
            tabIndex={active || (!chosen && i === 0) ? 0 : -1}
            disabled={disabled || o.disabled}
            onClick={() => { if (!active) onChange(o.id); }}
            className={`${pick} ${fill ? "min-w-0 flex-[1_1_0]" : ""} whitespace-nowrap leading-[1.2] disabled:cursor-not-allowed disabled:text-[var(--text-off)] transition-colors duration-[var(--motion-state)] ease-[var(--ease-state)] pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] phone:min-h-[44px] phone:flex-[1_0_auto] phone:px-2.5 phone:text-center ${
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
