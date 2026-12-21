// Survey's phone layout, in numbers (owner 2026-12-07: Walkthru's phone app
// should be "extremely similar to Survey" with only the differences a phone
// needs). Each value is copied from Survey's phone styles so the two apps
// line up; the Survey file is named beside each group. Plain data and pure
// helpers only, so the tests can read it without React Native.

/** Bottom tab bar: Survey's native-shell `.mobile-home-tabs` (hub.css). */
export const TAB_BAR = {
  height: 56,
  padding: 4,
  buttonHeight: 48,
  buttonRadius: 10,
  icon: 16,
  label: 11,
  gap: 3,
  /** The active tab's accent line along its top edge. */
  activeLine: 2,
} as const;

/** Home header: two 28px rows (hub.css "mobile hub header"). */
export const HOME_HEADER = {
  rowHeight: 28,
  paddingVertical: 14,
  paddingHorizontal: 12,
  rowGap: 12,
  title: 22,
  count: 11,
  avatar: 28,
  control: 28,
  sortMaxWidth: 112,
} as const;

/** The one rounded list card each Home tab scrolls (hub.css `.hub-list-panel`). */
export const LIST_PANEL = {
  radius: 10,
  marginHorizontal: 10,
  marginVertical: 8,
  rowMinHeight: 64,
  title: 13,
  meta: 11,
  thumbWidth: 52,
  thumbHeight: 54,
  folderTile: 40,
} as const;

/**
 * Home's phone navigation. Survey's phone APP (its Expo shell asks its Home
 * for mobileNav=tabs) has a bottom bar: Documents, Projects, Templates, with
 * Archive in the avatar's menu. Only Survey's phone WEB page uses the ☰ title
 * menu. KAL-962 (owner 2026-12-21: "the mobile Walkthru doesn't have the
 * bottom tabs for Documents, Projects, and Templates like it should"): the
 * Walkthru phone app copies Survey's phone app, so tabs.
 */
export const HOME_NAV: "menu" | "tabs" = "tabs";

/** Survey's phone action menus (.hub-menu / .hub-menu__item on a phone, suite look). */
export const MENU = {
  padding: 4,
  row: 44,
  rowPadX: 10,
  rowGap: 10,
  font: 13,
  icon: 16,
  gap: 6,
  minWidth: 200,
} as const;

/** Survey's menu motion: menus slide 8px in over 100ms and fade out over
 * 80ms; the ☰ title menu fades and slides 4px both ways over 140ms. */
export const MENU_MOTION = {
  menu: { inMs: 100, outMs: 80, shift: 8 },
  section: { inMs: 140, outMs: 140, shift: 4 },
} as const;

/** The ☰ title switch and its menu (hub.css .hub-title-switch, .hub-section-menu;
 * rows 44 tall per Survey fix S1). */
export const SECTION_MENU = {
  glyph: 20,
  gap: 8,
  menuGap: 10,
  minWidth: 164,
  padding: 5,
  rowGap: 2,
  row: 44,
  rowPadLeft: 8,
  rowPadRight: 10,
  rowIconGap: 9,
  rowRadius: 6,
  font: 12,
  icon: 14,
} as const;

/** The Show / Sort control and menu (hub.css .documents-mobile-sort-control / -menu). */
export const SHOW_MENU = {
  slotMaxWidth: 112,
  slotMinWidth: 84,
  boxHeight: 28,
  boxPadX: 10,
  boxGap: 6,
  glyph: 12,
  width: 176,
  padding: 5,
  row: 44,
  rowPadX: 9,
  rowRadius: 5,
  font: 12,
  heading: 11,
} as const;

/**
 * Survey's phone document row (hub.css "ONE PANEL PER LIST", the last and
 * winning rules of its phone block): rows are lines in the one list panel,
 * at least 64 tall (--mobile-list-card-h), parted by a hairline, on a
 * 22 / 1fr / 52 grid with 8px gaps and 8 10 8 4 padding; the ⋮ button's
 * 44px tap box overhangs its 22px column.
 */
export const HOME_CARD = {
  minHeight: 64,
  lead: 22,
  thumb: 52,
  gap: 8,
  padTop: 8,
  padBottom: 8,
  padLeft: 4,
  padRight: 10,
  title: 13,
  meta: 11,
  more: 14,
  check: 18,
} as const;

/** Survey's label chip (homeLibrary.css .home-tag-chip) and its toggle on touch. */
export const LABEL_CHIP = {
  height: 20,
  padX: 7,
  radius: 10,
  font: 11,
  max: 3,
  toggleHeight: 44,
  togglePadX: 14,
  toggleFont: 13,
  popoverWidth: 300,
  popoverPad: 12,
  field: 44,
} as const;

/** Select mode's bar in header row two (hub.css SELECT MODE). */
export const SELECT_BAR = { button: 28, glyph: 18, gap: 10 } as const;

/** The phone details sheet (hub.css .documents-mobile-detail-*). */
export const DETAILS = {
  inset: 12,
  pad: 12,
  radius: 8,
  maxHeightShare: 0.82,
  maxHeight: 680,
  name: 14,
  meta: 11,
  pictureShare: 0.32,
  pictureMax: 250,
  pictureMin: 190,
  pictureRadius: 7,
  factLabel: 11,
  factValue: 12,
  actionGlyph: 18,
  inMs: 150,
  outMs: 120,
  scale: 0.98,
} as const;

/** Phone sheets (mobilePdfViewer.css `.mobile-pdf-sheet`, useMobileSheetMotion). */
export const SHEET = {
  radius: 16,
  handleRow: 20,
  handleWidth: 36,
  handleHeight: 4,
  headRow: 44,
  row: 44,
  inset: 16,
  openMs: 260,
  closeMs: 220,
  /** cubic-bezier(0.32, 0.72, 0, 1) */
  curve: [0.32, 0.72, 0, 1] as const,
  backdropAlpha: 0.3,
} as const;

/** Plan screen chrome (Survey's document viewer on the phone). */
export const VIEWER = {
  headerMinHeight: 44,
  headerGlyph: 17,
  undoGlyph: 14,
  pagePillWidth: 90,
  pagePillRadius: 8,
  railWidth: 36,
  railChip: 28,
  railChipRadius: 6,
  railGap: 5,
  railGlyph: 17,
  stripHeight: 36,
  dockBar: 36,
  dockMinInset: 10,
  dockSideButton: 30,
  dockGlyph: 20,
  hubPillMinWidth: 124,
  hubPillHeight: 30,
} as const;

/**
 * Where the plan's toasts start, below the safe area: under the header, and
 * under the tool strip too while one shows (Survey's ToastHost measures
 * `.mobile-pdf-header` and `.mobile-pdf-properties`), right of the rail.
 */
export function viewerToastChrome(stripShown: boolean, railShown: boolean): { top: number; left: number } {
  // With the rail covered (the Pages panel is up, its scrim over the rail),
  // the stack keeps the ordinary 16pt gutter.
  return { top: VIEWER.headerMinHeight + (stripShown ? VIEWER.stripHeight : 0), left: railShown ? VIEWER.railWidth + 8 : 16 };
}

/** Icons: Survey draws its own Lucide-like set at stroke 1.5. */
export const ICON_STROKE = 1.5;

/** Survey's phone touch target. Smaller painted controls get a hit pad to reach it. */
export const TOUCH_TARGET = 44;

/** The pad a painted control needs on each side to reach the touch target. */
export function hitPad(painted: number, target: number = TOUCH_TARGET): number {
  return Math.max(0, Math.ceil((target - painted) / 2));
}

/** Painted heights of the shared Button: Survey's 40px, and its 28px compact header button. */
export const BUTTON_HEIGHT = { regular: 40, compact: 28 } as const;

/**
 * The shared Button's hit pad: both sizes reach the touch target, so a
 * gloved thumb on New, Record or Back gets 44 points without the painted
 * button changing size (#823).
 */
export function buttonHitPad(size: keyof typeof BUTTON_HEIGHT): number {
  return hitPad(BUTTON_HEIGHT[size]);
}

export type HomeTab = "walkthroughs" | "projects" | "templates";

/**
 * The bottom bar's destinations, in Survey's order (Documents, Projects,
 * Templates). Settings is not a tab: as in Survey it opens from the avatar
 * at the right of the Home header.
 */
export function homeTabs(projectsEnabled: boolean): HomeTab[] {
  return projectsEnabled ? ["walkthroughs", "projects", "templates"] : ["walkthroughs", "templates"];
}

/** One or two letters for the avatar, from the name or else the email. */
export function avatarInitials(name: string | null | undefined, email: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  const local = (email ?? "").split("@")[0]!.replace(/[^a-z0-9]/gi, "");
  return local ? local.slice(0, 2).toUpperCase() : "?";
}

/** Survey's page pill text: "n / N". */
export function pagePillLabel(pageIndex: number, pageCount: number): string {
  const { current, total } = pagePillParts(pageIndex, pageCount);
  return `${current} / ${total}`;
}

/** The pill's two parts: Survey draws the ordinal in text-1 and "/ N" in text-2. */
export function pagePillParts(pageIndex: number, pageCount: number): { current: number; total: number } {
  const total = Math.max(1, pageCount);
  return { current: Math.min(Math.max(1, pageIndex + 1), total), total };
}

/** Survey's Home count beside the title, e.g. "3 walkthroughs". */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
