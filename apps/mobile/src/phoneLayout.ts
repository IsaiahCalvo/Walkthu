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
  pagePillWidth: 112,
  pagePillRadius: 10,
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
  const total = Math.max(1, pageCount);
  const current = Math.min(Math.max(1, pageIndex + 1), total);
  return `${current} / ${total}`;
}

/** Survey's Home count beside the title, e.g. "3 walkthroughs". */
export function countLabel(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}
