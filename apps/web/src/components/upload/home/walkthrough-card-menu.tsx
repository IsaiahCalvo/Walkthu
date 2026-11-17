"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

export type WalkthroughCardAction = "open" | "rename" | "duplicate" | "share" | "delete";

export type WalkthroughCardMenuState = {
  walkthroughId: string;
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
};

const MENU_WIDTH = 180;

const ITEMS: Array<{ action: WalkthroughCardAction; label: string; danger?: boolean }> = [
  { action: "open", label: "Open" },
  { action: "rename", label: "Rename…" },
  { action: "duplicate", label: "Duplicate" },
  { action: "share", label: "Share…" },
  { action: "delete", label: "Delete…", danger: true },
];

/** One walkthrough's actions on Home, from its ⋯ button or a right-click. */
export function WalkthroughCardMenu({
  menu,
  onAction,
  onClose,
}: {
  menu: WalkthroughCardMenuState;
  onAction: (action: WalkthroughCardAction, walkthroughId: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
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

  // Keep the whole menu on screen once its real height is known.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { height } = el.getBoundingClientRect();
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - 8 - height))}px`;
  }, [menu.y, menu.touch]);

  const left = Math.max(8, Math.min(menu.x, window.innerWidth - MENU_WIDTH - 8));
  // Rendered inside Home (not portalled) so it keeps Home's palette vars.
  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Walkthrough actions"
      data-testid="walkthrough-card-menu"
      className="fixed z-[200] rounded-[2px] border p-1 shadow-[0_12px_32px_rgba(0,0,0,0.28)]"
      style={{
        left,
        top: menu.y,
        width: MENU_WIDTH,
        background: "var(--paper)",
        borderColor: "var(--rule-strong)",
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {ITEMS.map((item) => (
        <button
          key={item.action}
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            onAction(item.action, menu.walkthroughId);
          }}
          className={`flex w-full items-center rounded-[2px] px-2 text-left cursor-pointer hover:bg-[var(--state-hover)] focus:bg-[var(--state-hover)] focus:outline-none active:bg-[var(--state-pressed)] ${
            menu.touch ? "min-h-[44px] text-[14px]" : "py-[6px] text-[13px]"
          }`}
          style={{ color: item.danger ? "var(--danger-text)" : "var(--ink)" }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
