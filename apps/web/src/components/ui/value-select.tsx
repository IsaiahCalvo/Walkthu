"use client";

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { MenuGlide } from "@/components/ui/menu-glide";
import { leavingProps, useExitPresence } from "@/components/viewer/use-exit-presence";
import { watchLightPopover } from "@/lib/dismiss-rules";
import { usePhoneLayout } from "@/lib/phone-layout";

export type ValueOption<T extends string = string> = {
  value: T;
  label: string;
  /** The heading its row stands under; rows of one group stand together. */
  group?: string;
};

/**
 * The app's drop-down for picking one value, in place of a browser <select>
 * (Survey's ValueSelect): a grey field with the value and a small chevron,
 * and the app's own menu under it, as wide as the field, the picked row
 * filled. The arrows, Home and End move, Enter and Space pick, Escape closes
 * only the list. A phone keeps the browser's own list (its wheel), in the same
 * grey field.
 *
 * `size="sm"` stands beside 30px fields. The list opens inside the nearest
 * open <dialog>, since a modal one covers everything outside it.
 */
export function ValueSelect<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled = false,
  placeholder = "",
  size = "md",
  className = "",
  tip,
  testId,
}: {
  label: string;
  value: T | "";
  options: readonly ValueOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  /** Shown, quieter, while the value is none of the options. */
  placeholder?: string;
  size?: "md" | "sm";
  className?: string;
  tip?: string;
  testId?: string;
}) {
  const phone = usePhoneLayout();
  const [at, setAt] = useState<{ left: number; top: number; bottom: number; width: number; host: HTMLElement } | null>(null);
  const [wanted, setOpen] = useState(false);
  const open = wanted && !disabled;
  const [shown, leaving] = useExitPresence(open);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const valueId = useId();
  const picked = options.find((option) => option.value === value);

  const show = () => {
    const el = button.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAt({ left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width, host: el.closest<HTMLElement>("dialog[open]") ?? document.body });
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!open) return;
    return watchLightPopover({
      contains: (target) => Boolean(button.current?.contains(target) || list.current?.contains(target)),
      close: (_event, reason) => close(reason === "escape"),
    });
  }, [open]);

  // Under the field, or above it when there is no room; the window's edge
  // never cuts it off.
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el || !at) return;
    const height = el.offsetHeight;
    const above = at.bottom + 6 + height > window.innerHeight - 8 && at.top - 6 - height >= 8;
    setUp(above);
    // A dialog with a transform is what `fixed` measures from.
    const base = at.host === document.body ? { left: 0, top: 0 } : hostOrigin(at.host);
    el.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - el.offsetWidth - 8)) - base.left}px`;
    el.style.top = `${(above ? at.top - 6 - height : at.bottom + 6) - base.top}px`;
    const current = el.querySelector<HTMLElement>('[aria-selected="true"]') ?? el.querySelector<HTMLElement>('[role="option"]');
    current?.focus({ preventScroll: true });
    current?.scrollIntoView?.({ block: "nearest" });
  }, [open, at]);

  if (phone) {
    return (
      <select
        aria-label={label}
        data-testid={testId}
        value={picked ? value : ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className={`min-h-11 w-full min-w-0 rounded-[6px] border-0 bg-[var(--hover)] px-2.5 text-[13px] font-medium text-[var(--text-2)] outline-none ${className}`}
      >
        {picked ? null : <option value="" disabled>{placeholder}</option>}
        {inGroups(options).map(({ group, rows }, index) => {
          const list = rows.map((option) => <option key={option.value} value={option.value}>{option.label}</option>);
          return group ? <optgroup key={index} label={group}>{list}</optgroup> : <Fragment key={index}>{list}</Fragment>;
        })}
      </select>
    );
  }

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]'));
    const now = rows.indexOf(document.activeElement as HTMLElement);
    const to = event.key === "ArrowDown" ? now + 1
      : event.key === "ArrowUp" ? now - 1
        : event.key === "Home" ? 0
          : event.key === "End" ? rows.length - 1 : null;
    if (event.key === "Tab") close(true);
    else if (to === null) return;
    event.preventDefault();
    event.stopPropagation();
    if (to !== null) rows[(to + rows.length) % rows.length]?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        // The name hides the button's own words: the value is read after it.
        aria-describedby={valueId}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-value={value}
        data-testid={testId}
        data-tip={tip}
        disabled={disabled}
        onClick={() => (open ? close(true) : show())}
        onKeyDown={(event) => {
          if (open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
          event.preventDefault();
          show();
        }}
        className={`value-select ${size === "sm" ? "is-small" : ""} ${className}`}
      >
        <span id={valueId} className={`min-w-0 flex-1 truncate text-left ${picked ? "" : "text-[var(--ink-muted)]"}`}>{picked?.label ?? placeholder}</span>
        <svg aria-hidden="true" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {shown && at ? createPortal(
        <div
          ref={list}
          role={leaving ? undefined : "listbox"}
          aria-label={label}
          data-menu-motion={up ? "up" : ""}
          {...leavingProps(leaving)}
          className="value-select-menu"
          style={{ minWidth: at.width }}
          onKeyDown={onListKey}
        >
          <MenuGlide />
          {inGroups(options).map(({ group, rows }, index) => (
            <Fragment key={index}>
              {group ? <div role="presentation" className="value-select-group">{group}</div>
                : index ? <div role="separator" className="value-select-line" /> : null}
              {rows.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  data-plain-states=""
                  tabIndex={-1}
                  onClick={() => {
                    close(true);
                    if (option.value !== value) onChange(option.value);
                  }}
                >
                  <span>{option.label}</span>
                </button>
              ))}
            </Fragment>
          ))}
        </div>,
        at.host,
      ) : null}
    </>
  );
}

/** Neighbouring rows with the same heading, together. */
function inGroups<T extends string>(options: readonly ValueOption<T>[]) {
  const groups: { group?: string; rows: ValueOption<T>[] }[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.group === option.group) last.rows.push(option);
    else groups.push({ group: option.group, rows: [option] });
  }
  return groups;
}

/** Where `position: fixed` starts inside `host`: a transformed box is its own frame. */
function hostOrigin(host: HTMLElement): { left: number; top: number } {
  const probe = document.createElement("i");
  probe.style.cssText = "position:fixed;left:0;top:0;width:0;height:0";
  host.append(probe);
  const { left, top } = probe.getBoundingClientRect();
  probe.remove();
  return { left, top };
}
