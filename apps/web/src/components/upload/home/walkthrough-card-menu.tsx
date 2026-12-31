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
  | "lock"
  | "offline"
  | "delete"
  | "send-survey"
  | "send-plot";

/** Rows that show only when Home can run them (Details on a phone,
 * Download, Add label…, Copy and Paste, Lock, the offline copy). */
const OPTIONAL_ACTIONS: readonly WalkthroughCardAction[] = ["details", "download", "labels", "clipboard-copy", "paste", "lock", "offline"];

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

/** The kinds of job, in their order; a line stands between two (KAL-1076). */
const JOB: Record<WalkthroughCardAction, number> = {
  open: 0, details: 0, rename: 0,
  duplicate: 1, "clipboard-copy": 1, paste: 1, labels: 1,
  download: 2, "send-survey": 2, "send-plot": 2, share: 2,
  move: 3, copy: 3, lock: 3, offline: 3,
  delete: 4,
};

/** Whether a document's plan and records are kept on this device. */
export type OfflineCopy = "none" | "saving" | "kept";

const OFFLINE_LABEL: Record<OfflineCopy, string> = {
  none: "Make available offline",
  saving: "Making available offline…",
  kept: "Remove offline copy",
};

/**
 * One document's rows, in the one order all three apps use (KAL-1001):
 * Open, Details (a phone), Rename, Duplicate, Copy, Paste, Add label… / Edit
 * labels…, Export original, Send to Survey, Send to Plot, Invite people or copy
 * link…, Move and Copy to project, Lock, Make available offline, and Delete last
 * behind a line. Export original saves the plan file as it came, with no marks,
 * so it is not called Export PDF as Survey's and Plot's rows are. Each
 * glyph is Survey's menuIconFor's; the
 * Send rows wear the app they go to (SUITE-RULES, "One icon for one thing").
 */
const ONE: Item[] = [
  { action: "open", label: "Open", icon: "document" },
  { action: "details", label: "Details", icon: "infoCircle" },
  { action: "rename", label: "Rename", icon: "edit" },
  { action: "duplicate", label: "Duplicate", icon: "duplicate" },
  { action: "clipboard-copy", label: "Copy", icon: "copy" },
  { action: "paste", label: "Paste", icon: "paste" },
  { action: "labels", label: "Add label…", icon: "tag" },
  { action: "download", label: "Export original", icon: "download" },
  { action: "send-survey", label: "Send to Survey", icon: "surveyApp" },
  { action: "send-plot", label: "Send to Plot", icon: "plotApp" },
  { action: "share", label: "Invite people or copy link…", icon: "share" },
  { action: "move", label: "Move to project…", icon: "moveTo" },
  { action: "copy", label: "Copy to project…", icon: "copyTo" },
  { action: "lock", label: "Lock document", icon: "lock" },
  { action: "offline", label: OFFLINE_LABEL.none, icon: "availableOffline" },
  { action: "delete", label: "Delete", danger: true, icon: "trash" },
];

/** A right-click in a pick of two or more: the same order, less what takes one document. */
const MANY: Item[] = [
  { action: "duplicate", label: "Duplicate", icon: "duplicate" },
  { action: "labels", label: "Add labels…", icon: "tag" },
  { action: "download", label: "Export originals", icon: "download" },
  { action: "share", label: "Invite people or copy link…", icon: "share" },
  { action: "move", label: "Move to project…", icon: "moveTo" },
  { action: "copy", label: "Copy to project…", icon: "copyTo" },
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
  renameReason = null,
  moveReason = null,
  copyReason = null,
  sendReason = null,
  shareReason = null,
  locked = false,
  lockReason = null,
  offline = "none",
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
  /** Why Rename is off (the document is locked, or this person may only look). */
  renameReason?: string | null;
  /** Why Move is off (the document is locked, or this person may only look). */
  moveReason?: string | null;
  /** Why Duplicate, Copy and Copy to project are off (this person may only look). */
  copyReason?: string | null;
  /** Why Send to Survey and Send to Plot are off (this person may only look). */
  sendReason?: string | null;
  /** Why Invite is off (only the owner changes who can see it). */
  shareReason?: string | null;
  /** The document is locked: "Unlock document". */
  locked?: boolean;
  /** Why this person can't lock or unlock it. */
  lockReason?: string | null;
  offline?: OfflineCopy;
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
    .map((item, index, shown) => ({
      key: item.action,
      line: !bulk && !item.danger && index > 0 && JOB[item.action] !== JOB[shown[index - 1].action],
      label: item.action === "delete"
        ? (bulk
          ? `Delete ${count} documents`
          : (deleteLabel ?? (deleteArchives ? "Delete" : "Delete forever…")))
        : item.action === "labels" && !bulk && hasLabels
          ? "Edit labels…"
          : item.action === "lock" && locked
            ? "Unlock document"
            : item.action === "offline" ? OFFLINE_LABEL[offline] : item.label,
      icon: item.icon ? <HomeIcon name={item.action === "lock" && locked ? "lockOpen" : item.icon} /> : undefined,
      danger: item.danger,
      // A walkthrough this person can't delete keeps its Delete row, dimmed
      // with no hover or press (suite rules, Disabled), and says why, so the
      // confirm box never opens for nothing.
      reason: item.action === "delete" && !canDelete
        ? deleteReason
        : item.action === "paste"
          ? pasteReason
          : item.action === "rename" ? renameReason
          : item.action === "move" ? moveReason
          : item.action === "duplicate" || item.action === "clipboard-copy" || item.action === "copy" ? copyReason
          : item.action === "lock" ? lockReason
          : item.action === "offline" && offline === "saving" ? "It is being kept on this device now"
          : item.action === "send-survey" || item.action === "send-plot" ? sendReason
          : item.action === "share" ? (bulk ? SHARE_ONE_AT_A_TIME : shareReason) : null,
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
