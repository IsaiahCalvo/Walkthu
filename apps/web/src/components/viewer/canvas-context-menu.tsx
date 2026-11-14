"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { RailIcon, type RailIconName } from "./floor-rail-icons";
import { TOUCH_MENU_ROW_PX } from "./touch-long-press";

const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", "Segoe UI", Roboto, Ubuntu, "Noto Sans", Arial, sans-serif';
const MENU_WIDTH = 188;

export type CanvasMenuItem =
  | {
      label: string;
      icon?: RailIconName;
      /** Shown on the right, e.g. "⌘C". */
      shortcut?: string;
      disabled?: boolean;
      destructive?: boolean;
      onSelect: () => void;
    }
  | "separator";

/**
 * The right-click menu on the page and on marks, styled like the Sheets
 * panel's page menu. Opens at a screen point and stays on screen.
 */
export function CanvasContextMenu({
  x,
  y,
  touch,
  label,
  items,
  onClose,
}: {
  x: number;
  y: number;
  /** A finger or pen opened it: finger-sized rows. */
  touch: boolean;
  label: string;
  items: CanvasMenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    const onScroll = (event: Event) => {
      if (ref.current?.contains(event.target as Node)) return;
      onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("wheel", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", onClose);
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({
      preventScroll: true,
    });
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("wheel", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const width = touch ? MENU_WIDTH + 32 : MENU_WIDTH;
  const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
  // Measured after the first paint: finger-sized rows make it tall.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const height = el.getBoundingClientRect().height;
    el.style.top = `${Math.max(8, Math.min(y, window.innerHeight - 8 - height))}px`;
  }, [y, items.length, touch]);

  const row = `flex w-full items-center gap-2 rounded px-2 text-left disabled:cursor-default disabled:opacity-40 enabled:hover:bg-[var(--bg-elev-2)] focus-visible:bg-[var(--bg-elev-2)] focus-visible:outline-none ${
    touch ? "text-[14px]" : "py-[6px] text-[12px]"
  }`;
  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      data-canvas-menu=""
      data-touch-menu={touch ? "" : undefined}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        event.preventDefault();
        const buttons = Array.from(
          ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
        );
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.key === "ArrowDown" ? 1 : -1;
        buttons[(at + step + buttons.length) % buttons.length]?.focus();
      }}
      className="fixed z-[1200] rounded-md border border-[var(--border-1)] bg-[var(--bg-chrome)] p-1 shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
      style={{ left, top: Math.max(8, y), width, fontFamily: FONT_FAMILY }}
    >
      {items.map((item, index) =>
        item === "separator" ? (
          <div key={`separator-${index}`} className="my-1 h-px bg-[var(--border-1)]" />
        ) : (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={`${row} ${
              item.destructive ? "text-[var(--destructive)]" : "text-[var(--text-primary)]"
            }`}
            style={touch ? { minHeight: TOUCH_MENU_ROW_PX } : undefined}
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
          >
            {item.icon ? <RailIcon name={item.icon} size={14} color="currentColor" /> : null}
            <span className="flex-1">{item.label}</span>
            {item.shortcut && !touch ? (
              <span className="text-[11px] text-[var(--text-muted)]">{item.shortcut}</span>
            ) : null}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
