import type { ReactNode } from "react";

/**
 * One icon for one action, everywhere Walkthru offers it: Home's menus, its
 * Select bar and its swipe blocks; Templates' menus, Select bars and swipe
 * blocks; and the viewer's selection quick bar (SUITE-RULES "One icon for one
 * thing"). The shapes are Survey's (src/Icons.jsx: duplicate is Lucide
 * copy-plus, moveTo, copy, share-2, trash), drawn at the house 1.5 stroke on
 * a 24-unit grid. Duplicate (copy-plus) and Copy (two sheets, no plus) never
 * share a glyph, and Move is the copy with its back sheet dashed and an arrow.
 *
 * ACTION_GLYPHS are the bare paths, for a caller that draws its own <svg>
 * (the quick bar sizes its own); ACTION_ICONS wrap them, sized by the
 * caller's CSS ([&_svg]:h-4 and the like).
 */
export type ActionIconName =
  | "duplicate"
  | "move"
  | "copy"
  | "share"
  | "delete"
  | "rename"
  | "remove"
  | "restore"
  | "select"
  | "done"
  | "add"
  | "download"
  | "label";

export const ACTION_GLYPHS: Record<ActionIconName, ReactNode> = {
  duplicate: (
    <>
      <path d="M15 12v6M12 15h6" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  move: (
    <>
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" strokeDasharray="1.5 3" />
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M11.5 15h6.5M15.5 12l3 3-3 3" />
    </>
  ),
  copy: (
    <>
      <rect width="14" height="14" x="8" y="8" rx="1.56" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="M8.6 13.5 15.4 17.5M15.4 6.5 8.6 10.5" />
    </>
  ),
  delete: (
    <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" />
  ),
  /** Survey's Rename (edit): a pencil on a square. */
  rename: (
    <>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5Z" />
    </>
  ),
  /** Out of a project: a folder with a minus. */
  remove: (
    <>
      <path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.5L10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z" />
      <path d="M9 13h6" />
    </>
  ),
  /** Back out of Archive: an arrow turning back. */
  restore: (
    <>
      <path d="M3 7v6h6" />
      <path d="M21 17a9 9 0 0 0-15-6.7L3 13" />
    </>
  ),
  /** A list's Select (Survey's listChecks, its section-head Select). */
  select: (
    <>
      <path d="M3 7 5 9 9 5M3 17l2 2 4-4" />
      <path d="M13 6h8M13 12h8M13 18h8" />
    </>
  ),
  /** Select mode's Done in a section head (Survey's editListDone). */
  done: (
    <>
      <path d="M3 6h18M3 12h9M3 18h5" />
      <path d="m13 17 3 3 5-6" />
    </>
  ),
  add: <path d="M12 5v14M5 12h14" />,
  // Survey's download and tag (labels) glyphs.
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />,
  label: (
    <>
      <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
      <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
    </>
  ),
};

const GLYPH = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function icon(name: ActionIconName) {
  return <svg {...GLYPH}>{ACTION_GLYPHS[name]}</svg>;
}

export const ACTION_ICONS: Record<ActionIconName, ReactNode> = {
  duplicate: icon("duplicate"),
  move: icon("move"),
  copy: icon("copy"),
  share: icon("share"),
  delete: icon("delete"),
  rename: icon("rename"),
  remove: icon("remove"),
  restore: icon("restore"),
  select: icon("select"),
  done: icon("done"),
  add: icon("add"),
  download: icon("download"),
  label: icon("label"),
};

/**
 * The More of every row's button and the Select bar's More: Survey's
 * vertical ⋮ (Icons.jsx more), three r1.5 dots on its 24-unit grid
 * (KAL-907 round 5: Survey's glyph in all three apps).
 */
export function MoreDots({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden="true" data-glyph="more" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <circle cx="12" cy="5" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="12" cy="19" r="1.5" />
    </svg>
  );
}

/**
 * The one close (and remove) cross, Survey's `close` icon (src/Icons.jsx),
 * drawn as the dialog's close is (dialog-close-button.tsx): two round-capped
 * strokes, never a typed ×. 13px is the dialog size.
 */
export function CloseIcon({ size = 13 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
    >
      <path d="M4 4l8 8M12 4l-8 8" />
    </svg>
  );
}

/** Survey's panelRight glyph (src/Icons.jsx): a box with its right column ruled off. It is
 * the icon of "Collapse menu" on every side panel; an X only ever means Close. */
export function PanelRightIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="1.67" stroke="currentColor" strokeWidth="1.5" />
      <path d="M14 4.5V19.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
