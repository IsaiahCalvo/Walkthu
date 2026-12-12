"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";

export type RowMenuItem = {
  key: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  /** Set: the row is off and its tooltip says why. */
  reason?: string | null;
};

export type RowMenuAt = { x: number; y: number; touch: boolean };

const MENU_WIDTH = 200;

/**
 * A row's ⋯ / right-click menu on Home's Projects (KAL-932), the same look
 * as a document's (walkthrough-card-menu.tsx): Survey's 28px rows of 13px
 * words behind a 14px icon, a line above the red row, finger-sized rows
 * when opened by touch. An off row stays, dimmed, and says why.
 */
export function HomeRowMenu({
  at,
  label,
  items,
  onPick,
  onClose,
}: {
  at: RowMenuAt;
  label: string;
  items: RowMenuItem[];
  onPick: (key: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { height } = el.getBoundingClientRect();
    el.style.top = `${Math.max(8, Math.min(at.y, window.innerHeight - 8 - height))}px`;
  }, [at.y]);

  const left = Math.max(8, Math.min(at.x, window.innerWidth - MENU_WIDTH - 8));
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      className="fixed z-[200] rounded-[8px] border p-1 shadow-[var(--shadow-popover)]"
      style={{ left, top: at.y, width: MENU_WIDTH, background: "var(--paper)", borderColor: "var(--rule)" }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => {
        const off = Boolean(item.reason);
        const ink = off ? "var(--disabled-ink)" : item.danger ? "var(--danger-text)" : "var(--ink)";
        return (
          <Fragment key={item.key}>
            {item.danger ? <div role="separator" className="my-1 h-px" style={{ background: "var(--rule)" }} /> : null}
            <button
              type="button"
              role="menuitem"
              aria-disabled={off || undefined}
              data-tip={item.reason || undefined}
              data-tip-side={off ? "left" : undefined}
              data-danger={item.danger ? "true" : undefined}
              onClick={() => {
                if (off) return;
                swallowTrailingClicks();
                onClose();
                onPick(item.key);
              }}
              className={`menu-row flex w-full items-center rounded-[4px] text-left focus:outline-none [&_svg]:h-[14px] [&_svg]:w-[14px] ${
                off ? "cursor-not-allowed" : "cursor-pointer focus-visible:bg-[var(--bg-elev-3)]"
              } ${at.touch ? "min-h-[44px] text-[14px]" : "h-7 pointer-coarse:h-auto pointer-coarse:min-h-[44px] max-sm:h-auto max-sm:min-h-[44px]"}`}
              style={{ color: ink }}
            >
              <span className="inline-flex shrink-0" style={{ color: off || item.danger ? ink : "var(--ink-muted)" }}>{item.icon}</span>
              {item.label}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

/** Opens a row's menu: the ⋯ button below itself, a right-click where it is. */
export function useRowMenu<T>() {
  const [menu, setMenu] = useState<{ row: T; at: RowMenuAt } | null>(null);
  return {
    menu,
    close: () => setMenu(null),
    open: (row: T, at: RowMenuAt) => setMenu({ row, at }),
  };
}

/** The ⋯ button at a row's right end: 24px, 44px for a finger. */
export function RowMoreButton({ name, onOpen }: { name: string; onOpen: (at: RowMenuAt) => void }) {
  const touch = useRef(false);
  return (
    <button
      type="button"
      aria-label={`More actions for ${name}`}
      aria-haspopup="menu"
      data-plain-states=""
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        touch.current = event.pointerType === "touch";
      }}
      onClick={(event) => {
        event.stopPropagation();
        const rect = event.currentTarget.getBoundingClientRect();
        onOpen({ x: rect.right - MENU_WIDTH, y: rect.bottom + 4, touch: touch.current });
      }}
      className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 max-md:h-11 max-md:w-11"
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.4" />
        <circle cx="8" cy="8" r="1.4" />
        <circle cx="12.5" cy="8" r="1.4" />
      </svg>
    </button>
  );
}
