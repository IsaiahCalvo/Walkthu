// Home's action menus on the phone (KAL-907 round 5): a document's ⋮ menu
// and Select mode's More, with Survey's rows, words, order and icons
// (DocumentsLedger.jsx's phone row menu, utils/menuItems.js). Walkthru's own
// rows (Send to Survey, Send to Plot) sit where Survey's Send to Walkthru and
// Send to Plot sit. Pure, so the tests pin the order.

export type MenuIcon =
  | "edit" | "copy" | "paste" | "tag" | "download" | "share" | "trash" | "survey" | "plot"
  | "archive" | "settings" | "cloud" | "info" | "signOut" | "document" | "folder" | "template" | null;

export type MenuItem = {
  key: string;
  label: string;
  icon?: MenuIcon;
  danger?: boolean;
  disabled?: boolean;
  /** A row that can't run says why instead (Survey's disabled-with-a-reason row). */
  reason?: string | null;
  run: () => void;
};

export type MenuRow = MenuItem | { separator: true; key: string };

/** Survey's menuIconFor: the icon a row's words call for, first match wins. */
export function menuIconFor(label: string): MenuIcon {
  const rules: Array<[RegExp, MenuIcon]> = [
    [/^copy\b/i, "copy"],
    [/^paste\b/i, "paste"],
    [/^rename\b/i, "edit"],
    [/^(add|edit) labels?\b/i, "tag"],
    [/^download\b|^export\b/i, "download"],
    [/^send to survey\b/i, "survey"],
    [/^send to plot\b/i, "plot"],
    [/^share\b/i, "share"],
    [/^delete\b|^remove\b/i, "trash"],
  ];
  return rules.find(([pattern]) => pattern.test(label.trim()))?.[1] ?? null;
}

/** Survey's arrangeMenuItems: danger rows last, behind one line. */
export function arrangeMenuItems(items: ReadonlyArray<MenuItem | null | false | undefined>): MenuRow[] {
  const list = items.filter((item): item is MenuItem => Boolean(item));
  const safe = list.filter((item) => !item.danger);
  const danger = list.filter((item) => item.danger);
  if (!danger.length) return safe;
  if (!safe.length) return danger;
  return [...safe, { separator: true, key: "danger-separator" }, ...danger];
}

export const NOT_OWNER_DELETE = "Only the owner can delete this document.";

/** One document's ⋮ menu, Survey's phone rows in Survey's order. */
export function documentMenuItems({
  hasLabels,
  canPaste,
  isOwner,
  run,
}: {
  hasLabels: boolean;
  canPaste: boolean;
  isOwner: boolean;
  run: (action: "details" | "rename" | "copy" | "paste" | "labels" | "download" | "send-survey" | "send-plot" | "share" | "delete") => void;
}): MenuRow[] {
  return arrangeMenuItems([
    // A phone has no preview panel: Details opens the details sheet.
    { key: "details", label: "Details", icon: null, run: () => run("details") },
    { key: "rename", label: "Rename", run: () => run("rename") },
    { key: "copy", label: "Copy", run: () => run("copy") },
    { key: "paste", label: "Paste", disabled: !canPaste, run: () => run("paste") },
    { key: "labels", label: hasLabels ? "Edit labels…" : "Add label…", run: () => run("labels") },
    { key: "download", label: "Download", run: () => run("download") },
    { key: "send-survey", label: "Send to Survey", run: () => run("send-survey") },
    { key: "send-plot", label: "Send to Plot", run: () => run("send-plot") },
    { key: "delete", label: "Delete", danger: true, reason: isOwner ? null : NOT_OWNER_DELETE, run: () => run("delete") },
    { key: "share", label: "Share", run: () => run("share") },
  ]).map((row) => ("separator" in row ? row : { ...row, icon: row.icon === undefined ? menuIconFor(row.label) : row.icon }));
}

/** Select mode's More (Survey's documentMoreItems): Download, Add labels…,
 * then the list export. */
export function selectionMoreItems({
  count,
  run,
}: {
  count: number;
  run: (action: "download" | "labels" | "export") => void;
}): MenuRow[] {
  const reason = count ? null : "Select documents first.";
  return arrangeMenuItems([
    { key: "download", label: "Download", reason, run: () => run("download") },
    { key: "labels", label: "Add labels…", reason, run: () => run("labels") },
    { key: "export", label: "Export list (CSV)", reason, run: () => run("export") },
  ]).map((row) => ("separator" in row ? row : { ...row, icon: menuIconFor(row.label) }));
}
