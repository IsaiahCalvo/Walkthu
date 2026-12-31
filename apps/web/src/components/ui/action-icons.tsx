import type { ReactNode } from "react";
import { SuiteIcon, suiteGlyph } from "@/components/ui/suite-icon";
import {
  iconClose,
  iconCopy,
  iconDownload,
  iconDuplicate,
  iconEdit,
  iconEditListDone,
  iconListChecks,
  iconMore,
  iconCopyTo,
  iconMoveTo,
  iconPanelRight,
  iconPlus,
  iconShare,
  iconTag,
  iconTrash,
} from "@/vendor/survey-look/suiteIcons";

/**
 * One icon for one action, everywhere Walkthru offers it: Home's menus, its
 * Select bar and its swipe blocks; Templates' menus, Select bars and swipe
 * blocks; and the viewer's selection quick bar (SUITE-RULES "One icon for one
 * thing"). The shapes come from Survey's icon file (ui/suite-icon.tsx); only
 * Remove and Restore are Walkthru's own. Duplicate (copy-plus) and Copy (two
 * sheets, no plus) never share a glyph.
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
  | "copyTo"
  | "label";

export const ACTION_GLYPHS: Record<ActionIconName, ReactNode> = {
  duplicate: suiteGlyph(iconDuplicate),
  move: suiteGlyph(iconMoveTo),
  copy: suiteGlyph(iconCopy),
  /** Copy to a project or a page: Move's arrow, with the first sheet left whole. */
  copyTo: suiteGlyph(iconCopyTo),
  share: suiteGlyph(iconShare),
  delete: suiteGlyph(iconTrash),
  rename: suiteGlyph(iconEdit),
  select: suiteGlyph(iconListChecks),
  done: suiteGlyph(iconEditListDone),
  add: suiteGlyph(iconPlus),
  download: suiteGlyph(iconDownload),
  label: suiteGlyph(iconTag),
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
  copyTo: icon("copyTo"),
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
  return <SuiteIcon icon={iconMore} size={size} data-glyph="more" />;
}

/** The one close (and remove) cross, never a typed ×. 13px is the dialog size. */
export function CloseIcon({ size = 13 }: { size?: number }) {
  return <SuiteIcon icon={iconClose} size={size} />;
}

/** A box with its right column ruled off: the icon of "Collapse menu" on every
 * side panel; an X only ever means Close. */
export function PanelRightIcon({ className }: { className?: string }) {
  return <SuiteIcon icon={iconPanelRight} className={className} />;
}
