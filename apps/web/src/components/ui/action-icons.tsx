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
  | "add";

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
  rename: <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />,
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
};

/**
 * The ⋯ of every row's More button and the Select bar's More: three level
 * dots, one radius, on a 16-unit grid (Survey's moreHorizontal).
 */
export function MoreDots({ size = 14 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 16 16" fill="currentColor">
      <circle cx="3.5" cy="8" r="1.4" />
      <circle cx="8" cy="8" r="1.4" />
      <circle cx="12.5" cy="8" r="1.4" />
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
