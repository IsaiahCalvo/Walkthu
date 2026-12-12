"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";

/**
 * One template's or one Category's actions, from its ⋯ button or a
 * right-click, in the same look as a document card's menu on Home
 * (walkthrough-card-menu.tsx, Survey's menu): a panel with a line, 8px
 * corners, 28px rows of 13px words behind a 14px icon, a line above Delete.
 */
export type TemplateItemAction = "rename" | "duplicate" | "move" | "copy" | "share" | "delete";

export type TemplateItemMenuState = {
  id: string;
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
};

export type TemplateItemMenuItem = {
  action: TemplateItemAction;
  label: string;
  /** Set when the row can't act now: it stays, dimmed, and says why. */
  disabledReason?: string;
};

const MENU_WIDTH = 185;

const ICON = {
  viewBox: "0 0 16 16",
  width: 14,
  height: 14,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.3,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ICONS: Record<TemplateItemAction, ReactNode> = {
  rename: (
    <svg {...ICON}>
      <path d="M10.5 2.5l3 3-8 8h-3v-3z" />
    </svg>
  ),
  duplicate: (
    <svg {...ICON}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
    </svg>
  ),
  move: (
    <svg {...ICON}>
      <path d="M2.5 8h9M8.5 5l3 3-3 3M13.5 3v10" />
    </svg>
  ),
  copy: (
    <svg {...ICON}>
      <rect x="2.5" y="2.5" width="7" height="7" rx="1" />
      <path d="M6.5 13.5h6a1 1 0 0 0 1-1v-6" />
    </svg>
  ),
  share: (
    <svg {...ICON}>
      <circle cx="4" cy="8" r="1.8" />
      <circle cx="12" cy="3.8" r="1.8" />
      <circle cx="12" cy="12.2" r="1.8" />
      <path d="m5.6 7.1 4.8-2.4M5.6 8.9l4.8 2.4" />
    </svg>
  ),
  delete: (
    <svg {...ICON}>
      <path d="M2.5 4.5h11M6.5 4.5v-2h3v2M4 4.5l.7 9h6.6l.7-9" />
    </svg>
  ),
};

/** One action's icon, as its menu row shows it (also a phone row's swipe block). */
export function TemplateItemIcon({ action }: { action: TemplateItemAction }) {
  return <>{ICONS[action]}</>;
}

/** Where a menu opens: at a right-click's point, or under the ⋯ button. */
export function menuStateFrom(
  id: string,
  event: {
    clientX: number;
    clientY: number;
    currentTarget: { getBoundingClientRect: () => DOMRect | { left: number; right: number; bottom: number } };
    nativeEvent?: Event;
    type?: string;
  },
): TemplateItemMenuState {
  const native = event.nativeEvent as (Event & { pointerType?: string }) | undefined;
  const touch = native?.pointerType === "touch" || native?.pointerType === "pen";
  if (event.type === "contextmenu") {
    return { id, x: event.clientX, y: event.clientY, touch };
  }
  const rect = event.currentTarget.getBoundingClientRect();
  return { id, x: rect.right - MENU_WIDTH, y: rect.bottom + 4, touch };
}

export function TemplateItemMenu({
  menu,
  label,
  items,
  onAction,
  onClose,
  onExplain,
}: {
  menu: TemplateItemMenuState;
  /** The menu's name for a screen reader, such as "Template actions". */
  label: string;
  items: TemplateItemMenuItem[];
  onAction: (action: TemplateItemAction, id: string) => void;
  onClose: () => void;
  /** A tap on a row that can't act says why here (hover alone hid it from a finger). */
  onExplain?: (reason: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  // Closing with Escape or a row gives focus back to the ⋯ that opened the
  // menu (a right-click leaves it where it was).
  useLayoutEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const menuNode = ref.current;
    return () => {
      const at = document.activeElement;
      const lost = !at || at === document.body || Boolean(menuNode?.contains(at));
      if (lost && opener && opener !== document.body && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (ref.current?.contains(target as Node)) return;
      // The ⋯ that opened this menu shuts it on its own click; closing here
      // too made that click open it again.
      if (target?.closest?.(`[data-menu-opener="${cssEscape(menu.id)}"]`)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    ref.current?.querySelector<HTMLButtonElement>("button:not([aria-disabled])")?.focus();
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose, menu.id]);

  // Keep the whole menu on screen once its real height is known.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { height } = el.getBoundingClientRect();
    el.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - 8 - height))}px`;
  }, [menu.y, menu.touch]);

  const left = Math.max(8, Math.min(menu.x, window.innerWidth - MENU_WIDTH - 8));
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      data-testid="template-item-menu"
      className="fixed z-[200] rounded-[8px] border p-1 shadow-[var(--shadow-popover)] [animation:wt-menu-in_var(--motion-menu)_var(--ease-out)]"
      style={{ left, top: menu.y, width: MENU_WIDTH, background: "var(--paper)", borderColor: "var(--rule)" }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        // Tab leaves a menu: it shuts and focus goes back to its ⋯.
        if (event.key === "Tab") {
          event.preventDefault();
          onClose();
          return;
        }
        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const rows = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? []);
        if (rows.length === 0) return;
        if (event.key === "Home") {
          rows[0]?.focus();
          return;
        }
        if (event.key === "End") {
          rows[rows.length - 1]?.focus();
          return;
        }
        const at = rows.indexOf(document.activeElement as HTMLButtonElement);
        const step = event.key === "ArrowDown" ? 1 : -1;
        rows[(at + step + rows.length) % rows.length]?.focus();
      }}
    >
      {items.map((item) => {
        const danger = item.action === "delete";
        const off = Boolean(item.disabledReason);
        const ink = off ? "var(--disabled-ink)" : danger ? "var(--danger-text)" : "var(--ink)";
        const iconInk = off ? "var(--disabled-ink)" : danger ? "var(--danger-text)" : "var(--ink-muted)";
        const reasonId = off ? `template-menu-reason-${item.action}` : undefined;
        return (
          <Fragment key={item.action}>
            {danger ? <div role="separator" className="my-1 h-px" style={{ background: "var(--rule)" }} /> : null}
            <button
              type="button"
              role="menuitem"
              aria-disabled={off || undefined}
              aria-describedby={reasonId}
              data-tip={item.disabledReason}
              data-tip-side={off ? "left" : undefined}
              data-danger={danger ? "true" : undefined}
              onClick={() => {
                if (off) {
                  // A finger never sees the hover chip: say why out loud.
                  onExplain?.(item.disabledReason as string);
                  onClose();
                  return;
                }
                // A double-clicked row must not also act on what is under it.
                swallowTrailingClicks();
                onClose();
                onAction(item.action, menu.id);
              }}
              className={`menu-row flex w-full items-center rounded-[4px] text-left focus:outline-none ${
                off ? "cursor-not-allowed" : "cursor-pointer focus-visible:bg-[var(--bg-elev-3)]"
              } ${menu.touch ? "min-h-[44px] text-[14px]" : "h-7 pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] max-sm:h-auto max-sm:min-h-[44px] max-sm:text-[14px]"}`}
              style={{ color: ink }}
            >
              <span className="inline-flex shrink-0" style={{ color: iconInk }}>
                {ICONS[item.action]}
              </span>
              {item.label}
              {off ? (
                <span id={reasonId} className="sr-only">
                  {item.disabledReason}
                </span>
              ) : null}
            </button>
          </Fragment>
        );
      })}
    </div>
  );
}

function cssEscape(value: string): string {
  return typeof CSS !== "undefined" && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, "\\$&");
}

/** The ⋯ button that opens a row's menu; a second click on it shuts it. */
export function MoreButton({
  label,
  open,
  onOpen,
  menuId,
  className = "",
}: {
  label: string;
  open: boolean;
  /** Opens the menu, or shuts it when it is open (the caller toggles). */
  onOpen: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  /** The row's id, so the open menu knows its own ⋯. */
  menuId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      data-menu-opener={menuId}
      data-tip="More"
      data-tip-side="below"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(event);
      }}
      className={`inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[6px] text-[var(--ink-muted)] hover:text-[var(--ink)] pointer-coarse:h-11 pointer-coarse:w-11 max-sm:h-11 max-sm:w-11 ${className}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" width="14" height="14" fill="currentColor">
        <circle cx="3.5" cy="8" r="1.2" />
        <circle cx="8" cy="8" r="1.2" />
        <circle cx="12.5" cy="8" r="1.2" />
      </svg>
    </button>
  );
}
