"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { swallowTrailingClicks } from "@/lib/swallow-trailing-clicks";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";

export type WalkthroughCardAction = "open" | "rename" | "duplicate" | "share" | "delete" | "archive" | "send-survey" | "send-plot";

export type WalkthroughCardMenuState = {
  walkthroughId: string;
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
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

const ITEMS: Array<{ action: WalkthroughCardAction; label: string; danger?: boolean; icon: ReactNode }> = [
  {
    action: "open",
    label: "Open",
    icon: (
      <svg {...ICON}>
        <path d="M6.5 3.5h-3v9h9v-3M9 3h4v4M13 3 7.5 8.5" />
      </svg>
    ),
  },
  {
    action: "rename",
    label: "Rename…",
    icon: (
      <svg {...ICON}>
        <path d="M10.5 2.5l3 3-8 8h-3v-3z" />
      </svg>
    ),
  },
  {
    action: "duplicate",
    label: "Duplicate",
    icon: (
      <svg {...ICON}>
        <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
        <path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" />
      </svg>
    ),
  },
  {
    action: "share",
    label: "Share…",
    icon: (
      <svg {...ICON}>
        <circle cx="4" cy="8" r="1.8" />
        <circle cx="12" cy="3.8" r="1.8" />
        <circle cx="12" cy="12.2" r="1.8" />
        <path d="m5.6 7.1 4.8-2.4M5.6 8.9l4.8 2.4" />
      </svg>
    ),
  },
  // One icon per app it sends to (SUITE-RULES "One icon for one thing"):
  // Lucide clipboard-check is Survey, drafting-compass is Plot. On a 24 box,
  // stroke 1.95 draws as thick as the 16 box's 1.3 at this size.
  {
    action: "send-survey",
    label: "Send to Survey",
    icon: (
      <svg {...ICON} viewBox="0 0 24 24" strokeWidth={1.95} data-icon="clipboard-check">
        <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
        <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
        <path d="m9 14 2 2 4-4" />
      </svg>
    ),
  },
  {
    action: "send-plot",
    label: "Send to Plot",
    icon: (
      <svg {...ICON} viewBox="0 0 24 24" strokeWidth={1.95} data-icon="drafting-compass">
        <path d="m12.99 6.74 1.93 3.44" />
        <path d="M19.136 12a10 10 0 0 1-14.271 0" />
        <path d="m21 21-2.16-3.84" />
        <path d="m3 21 8.02-14.26" />
        <circle cx="12" cy="5" r="2" />
      </svg>
    ),
  },
  {
    action: "archive",
    label: "Archive",
    icon: <svg {...ICON} viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M12 7V12L15 14" /></svg>,
  },
  {
    action: "delete",
    label: "Delete…",
    danger: true,
    icon: (
      <svg {...ICON}>
        <path d="M2.5 4.5h11M6.5 4.5v-2h3v2M4 4.5l.7 9h6.6l.7-9" />
      </svg>
    ),
  },
];

/** One walkthrough's actions on Home, from its ⋯ button or a right-click. */
export function WalkthroughCardMenu({
  menu,
  canDelete = true,
  canArchive = canDelete,
  onAction,
  onClose,
}: {
  menu: WalkthroughCardMenuState;
  /** False greys out Delete: this person may not delete the walkthrough. */
  canDelete?: boolean;
  canArchive?: boolean;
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
      // Survey's menu (KAL-789): a panel with a line, 8px corners, 28px rows
      // of 13px words behind a 14px icon, and a line above Delete.
      className="fixed z-[200] rounded-[8px] border p-1 shadow-[var(--shadow-popover)]"
      style={{
        left,
        top: menu.y,
        width: MENU_WIDTH,
        background: "var(--paper)",
        borderColor: "var(--rule)",
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      {ITEMS.map((item) => (
        <Fragment key={item.action}>
          {item.danger ? (
            <div role="separator" className="my-1 h-px" style={{ background: "var(--rule)" }} />
          ) : null}
          {(() => {
            // A walkthrough this person can't delete keeps its Delete row,
            // dimmed with no hover or press (suite rules, Disabled), and the
            // tooltip says why, so the confirm box never opens for nothing.
            const off = item.action === "delete" ? !canDelete : item.action === "archive" && !canArchive;
            const ink = off ? "var(--disabled-ink)" : item.danger ? "var(--danger-text)" : "var(--ink)";
            const iconInk = off ? "var(--disabled-ink)" : item.danger ? "var(--danger-text)" : "var(--ink-muted)";
            return (
          <button
            type="button"
            role="menuitem"
            aria-disabled={off || undefined}
            data-tip={off ? (item.action === "archive" ? "Only the document owner can archive it." : WALKTHROUGH_DELETE_NOT_ALLOWED) : undefined}
            data-tip-side={off ? "left" : undefined}
            data-danger={item.danger ? "true" : undefined}
            onClick={() => {
              if (off) return;
              // A double-clicked row must not also open the card under it.
              swallowTrailingClicks();
              onClose();
              onAction(item.action, menu.walkthroughId);
            }}
            className={`menu-row flex w-full items-center rounded-[4px] text-left focus:outline-none ${
              off ? "cursor-not-allowed" : "cursor-pointer focus-visible:bg-[var(--bg-elev-3)]"
            } ${menu.touch ? "min-h-[44px] text-[14px]" : "h-7 pointer-coarse:h-auto pointer-coarse:min-h-[44px] pointer-coarse:text-[14px] max-sm:h-auto max-sm:min-h-[44px] max-sm:text-[14px]"}`}
            style={{ color: ink }}
          >
            <span
              className="inline-flex shrink-0"
              style={{ color: iconInk }}
            >
              {item.icon}
            </span>
            {item.label}
          </button>
            );
          })()}
        </Fragment>
      ))}
    </div>
  );
}
