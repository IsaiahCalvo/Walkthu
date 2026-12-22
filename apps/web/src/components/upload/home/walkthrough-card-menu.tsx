"use client";

import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { HomeRowMenu, type RowMenuItem } from "./home-row-menu";
import { HomeIcon, type HomeIconName } from "./home-icons";

export type WalkthroughCardAction =
  | "open"
  | "details"
  | "rename"
  | "clipboard-copy"
  | "paste"
  | "duplicate"
  | "share"
  | "download"
  | "labels"
  | "move"
  | "copy"
  | "delete"
  | "send-survey"
  | "send-plot";

/** Rows that show only when Home can run them (Details on a phone,
 * Download, Add label…, Copy and Paste). */
const OPTIONAL_ACTIONS: readonly WalkthroughCardAction[] = ["details", "download", "labels", "clipboard-copy", "paste"];

export type WalkthroughCardMenuState = {
  walkthroughId: string;
  x: number;
  y: number;
  /** Opened by touch: finger-sized rows. */
  touch: boolean;
  /** What opened it; focus goes back there when it closes. */
  trigger?: HTMLElement | null;
  /** A ⋮ button's menu sits right-aligned under it. */
  endX?: number;
};

/** Survey's row menu: at least 168px (DocumentsLedger DocumentActionMenu). */
export const CARD_MENU_WIDTH = 168;

export const SHARE_ONE_AT_A_TIME = "Share one document at a time";

type Item = { action: WalkthroughCardAction; label: string; danger?: boolean; icon?: HomeIconName };

/**
 * One document's rows, in Survey's order and words (DocumentsLedger.jsx,
 * KAL-907 round 5): Details (a phone), Rename, Copy, Paste, Add label… /
 * Edit labels…, Download, Send to Survey, Send to Plot, Share, then
 * Walkthru's Move and Copy to project where Survey has Lock, and Delete
 * last behind a line. A cloud document has no Open: a click or a tap opens
 * it (Survey's rule, decision 5). Each glyph is Survey's menuIconFor's; the
 * Send rows wear the app they go to (SUITE-RULES, "One icon for one thing").
 */
const ONE: Item[] = [
  { action: "details", label: "Details", icon: "infoCircle" },
  { action: "rename", label: "Rename", icon: "edit" },
  { action: "clipboard-copy", label: "Copy", icon: "copy" },
  { action: "paste", label: "Paste", icon: "paste" },
  { action: "labels", label: "Add label…", icon: "tag" },
  { action: "download", label: "Download", icon: "download" },
  { action: "send-survey", label: "Send to Survey", icon: "sendToSurvey" },
  { action: "send-plot", label: "Send to Plot", icon: "sendToPlot" },
  { action: "share", label: "Share", icon: "share" },
  { action: "move", label: "Move to project…", icon: "moveTo" },
  { action: "copy", label: "Copy to project…", icon: "moveTo" },
  { action: "delete", label: "Delete", danger: true, icon: "trash" },
];

/** A right-click in a pick of two or more: Survey's bulk rows, in its order. */
const MANY: Item[] = [
  { action: "download", label: "Download", icon: "download" },
  { action: "move", label: "Move to project…", icon: "moveTo" },
  { action: "copy", label: "Copy to project…", icon: "moveTo" },
  { action: "duplicate", label: "Duplicate", icon: "duplicate" },
  { action: "labels", label: "Add labels…", icon: "tag" },
  { action: "share", label: "Share", icon: "share" },
  { action: "delete", label: "Delete", danger: true, icon: "trash" },
];

/**
 * One walkthrough's actions on Home, from its ⋯ button or a right-click,
 * drawn by Home's one row menu (home-row-menu.tsx). `menu` null closes it.
 */
export function WalkthroughCardMenu({
  menu,
  canDelete = true,
  deleteArchives = false,
  deleteLabel,
  deleteReason = WALKTHROUGH_DELETE_NOT_ALLOWED,
  count = 1,
  canMove = true,
  extras = [],
  hasLabels = false,
  pasteReason = null,
  onAction,
  onClose,
  onExplain,
}: {
  menu: WalkthroughCardMenuState | null;
  /** False greys out Delete: this person may not delete the walkthrough. */
  canDelete?: boolean;
  /** Delete moves it to Archive (it can be undone), as Survey's does, so it
   * needs no confirm and no "…". Else Delete… asks, then deletes for good. */
  deleteArchives?: boolean;
  /** Delete's own words, when neither of those fits (a pick of your own
   * and others' documents: "Delete…"). */
  deleteLabel?: string;
  /** Why Delete is off, in its tooltip. */
  deleteReason?: string;
  /** Opened on one of several picked documents: the menu acts on them all. */
  count?: number;
  /** False hides Move and Copy (no projects to put a document in here). */
  canMove?: boolean;
  /** Details, Download, Add label…, Copy and Paste show only when listed. */
  extras?: readonly WalkthroughCardAction[];
  /** The document already has labels: "Edit labels…", as Survey's. */
  hasLabels?: boolean;
  /** Why Paste is off (nothing copied yet). */
  pasteReason?: string | null;
  onAction: (action: WalkthroughCardAction, walkthroughId: string) => void;
  onClose: () => void;
  /** Says why a tapped row is off (a finger sees no tooltip). */
  onExplain?: (reason: string) => void;
}) {
  const bulk = count > 1;
  const items: RowMenuItem[] = (bulk ? MANY : ONE)
    .filter((item) =>
      (canMove || (item.action !== "move" && item.action !== "copy")) &&
      (!OPTIONAL_ACTIONS.includes(item.action) || extras.includes(item.action)))
    .map((item) => ({
      key: item.action,
      label: item.action === "delete"
        ? (bulk
          ? `Delete ${count} documents`
          : (deleteLabel ?? (deleteArchives ? "Delete" : "Delete forever…")))
        : item.action === "labels" && !bulk && hasLabels
          ? "Edit labels…"
          : item.label,
      icon: item.icon ? <HomeIcon name={item.icon} /> : undefined,
      danger: item.danger,
      // A walkthrough this person can't delete keeps its Delete row, dimmed
      // with no hover or press (suite rules, Disabled), and says why, so the
      // confirm box never opens for nothing.
      reason: item.action === "delete" && !canDelete
        ? deleteReason
        : item.action === "paste"
          ? pasteReason
          : bulk && item.action === "share" ? SHARE_ONE_AT_A_TIME : null,
    }));
  return (
    <HomeRowMenu
      at={menu}
      label={bulk ? `Actions for ${count} documents` : "Walkthrough actions"}
      items={items}
      width={CARD_MENU_WIDTH}
      testId="walkthrough-card-menu"
      onClose={onClose}
      onExplain={onExplain}
      onPick={(key) => { if (menu) onAction(key as WalkthroughCardAction, menu.walkthroughId); }}
    />
  );
}
