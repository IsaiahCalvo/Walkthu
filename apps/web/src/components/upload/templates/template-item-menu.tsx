"use client";

import { type MouseEvent as ReactMouseEvent } from "react";
import { ACTION_ICONS } from "@/components/ui/action-icons";
import {
  HomeRowMenu,
  ROW_MENU_WIDTH,
  RowMoreButton,
  type RowMenuItem,
} from "../home/home-row-menu";

/**
 * One template's or one Category's actions, from its ⋯ button or a
 * right-click: Home's one row menu (home-row-menu.tsx, Survey's menu), so
 * Templates and Home share its look, keyboard (arrows, Home, End, Escape and
 * Tab back to the ⋯), exit motion and the toast that says why an off row
 * can't run.
 */
export type TemplateItemAction = "rename" | "duplicate" | "move" | "copy" | "share" | "delete";

export type TemplateItemMenuState = {
  id: string;
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
  /** The ⋯ that opened it: focus goes back there, and it shuts the menu. */
  trigger?: HTMLElement | null;
};

export type TemplateItemMenuItem = {
  action: TemplateItemAction;
  label: string;
  /** Set when the row can't act now: it stays, dimmed, and says why. */
  disabledReason?: string;
};

const ICON_OF: Record<TemplateItemAction, keyof typeof ACTION_ICONS> = {
  rename: "rename",
  duplicate: "duplicate",
  move: "move",
  copy: "copy",
  share: "share",
  delete: "delete",
};

/** One action's icon, as its menu row shows it (also a phone row's swipe block). */
export function TemplateItemIcon({ action }: { action: TemplateItemAction }) {
  return <>{ACTION_ICONS[ICON_OF[action]]}</>;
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
  const trigger =
    typeof HTMLElement !== "undefined" && event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  return { id, x: rect.right - ROW_MENU_WIDTH, y: rect.bottom + 4, touch, trigger };
}

/** The rows as Home's menu takes them: the red one is Delete. */
export function rowMenuItems(items: TemplateItemMenuItem[]): RowMenuItem[] {
  return items.map((item) => ({
    key: item.action,
    label: item.label,
    icon: ACTION_ICONS[ICON_OF[item.action]],
    danger: item.action === "delete",
    reason: item.disabledReason ?? null,
  }));
}

/**
 * Stays mounted: `menu` null closes it, and it fades out as Home's menus do,
 * keeping the rows it showed while it leaves.
 */
export function TemplateItemMenu({
  menu,
  label,
  items,
  onAction,
  onClose,
  onExplain,
}: {
  menu: TemplateItemMenuState | null;
  /** The menu's name for a screen reader, such as "Template actions". */
  label: string;
  items: TemplateItemMenuItem[];
  onAction: (action: TemplateItemAction, id: string) => void;
  onClose: () => void;
  /** A tap on a row that can't act says why here (hover alone hid it from a finger). */
  onExplain?: (reason: string) => void;
}) {
  return (
    <HomeRowMenu
      at={menu ? { x: menu.x, y: menu.y, touch: menu.touch, trigger: menu.trigger } : null}
      label={label}
      items={rowMenuItems(items)}
      testId="template-item-menu"
      onClose={onClose}
      onExplain={onExplain}
      onPick={(key) => {
        if (menu) onAction(key as TemplateItemAction, menu.id);
      }}
    />
  );
}

/** The ⋯ button that opens a row's menu (Home's one ⋯); a second click on it shuts it. */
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
    <RowMoreButton name={label} label={label} open={open} menuId={menuId} className={className} onPress={onOpen} />
  );
}
