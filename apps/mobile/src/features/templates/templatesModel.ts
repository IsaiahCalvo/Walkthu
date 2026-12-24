// The Templates tab's rules, kept apart from React Native so the tests can
// read them: the menus and their reasons (the web's template-panel-model.ts),
// search, counts, the back-swipe and row-swipe numbers (Survey's
// useMobileEdgeSwipeBack.js and swipeActions.js) and the drag-to-reorder maths.
import type { CategoryView, TemplateView } from "@/lib/templateOutbox";

export type MenuAction = "rename" | "duplicate" | "move" | "copy" | "share" | "delete";
export type MenuItem = { action: MenuAction; label: string; disabledReason?: string; danger?: boolean };

export const READ_ONLY_REASONS = {
  rename: "Only the template owner can rename this template.",
  share: "Only the template owner can share this template.",
  delete: "Only the template owner can delete this template.",
} as const;
// No "Upgrade": the store apps point at nothing sold outside them (Apple 3.1.1).
export const TEMPLATE_LIMIT_DUPLICATE_REASON = "Free plan limit reached.";
export const TEMPLATE_LIMIT_COPY_REASON = "Free plan limit reached.";
export const NO_OTHER_TEMPLATE_REASON = "Make another template first.";
export const SHARED_BADGE_REASON = "Shared with you. Only its owner can change it.";
export const SHARED_NOT_SELECTABLE = "Shared templates can’t be selected. Only their owner can change them.";
export const OFFLINE_ONLY_REASON = "You’re offline. Try again when you’re connected.";
export const QUEUED_NOTE = "Saved on this device. It sends when you’re back online.";

/** A template someone else owns can be read here; only its owner can change it. */
export function templateIsReadOnly(template: Pick<TemplateView, "ownerId"> | null | undefined, userId: string): boolean {
  return Boolean(template?.ownerId && template.ownerId !== userId);
}

/**
 * A template row's menu: Rename, Duplicate, Copy, Share, Delete (Survey's
 * and the web's order and reasons). A template has nowhere to be copied to, so
 * Copy makes a copy of it, as Survey's row menu does.
 */
export function templateMenuItems({ readOnly, atTemplateLimit, offline = false }: {
  readOnly: boolean;
  atTemplateLimit: boolean;
  offline?: boolean;
}): MenuItem[] {
  const online = offline ? OFFLINE_ONLY_REASON : undefined;
  return [
    { action: "rename", label: "Rename", disabledReason: readOnly ? READ_ONLY_REASONS.rename : undefined },
    { action: "duplicate", label: "Duplicate", disabledReason: online ?? (atTemplateLimit ? TEMPLATE_LIMIT_DUPLICATE_REASON : undefined) },
    { action: "copy", label: "Copy", disabledReason: online ?? (atTemplateLimit ? TEMPLATE_LIMIT_COPY_REASON : undefined) },
    { action: "share", label: "Share", disabledReason: readOnly ? READ_ONLY_REASONS.share : online },
    { action: "delete", label: "Delete", danger: true, disabledReason: readOnly ? READ_ONLY_REASONS.delete : online },
  ];
}

/** A Category row's menu: Rename, Duplicate, Move, Copy, Share, Delete (web order, Survey's words). */
export function categoryMenuItems({ hasOtherOwnTemplate, offline = false }: { hasOtherOwnTemplate: boolean; offline?: boolean }): MenuItem[] {
  const online = offline ? OFFLINE_ONLY_REASON : undefined;
  const nowhere = online ?? (hasOtherOwnTemplate ? undefined : NO_OTHER_TEMPLATE_REASON);
  return [
    { action: "rename", label: "Rename" },
    { action: "duplicate", label: "Duplicate", disabledReason: online },
    { action: "move", label: "Move", disabledReason: nowhere },
    { action: "copy", label: "Copy", disabledReason: nowhere },
    { action: "share", label: "Share", disabledReason: online },
    { action: "delete", label: "Delete", danger: true, disabledReason: online },
  ];
}

/** The phone's swipe sets (web templates-panel.tsx): template rows and Category rows. */
export const TEMPLATE_SWIPE: MenuAction[] = ["duplicate", "share", "delete"];
export const CATEGORY_SWIPE: MenuAction[] = ["duplicate", "move", "copy", "delete"];

export function countWords(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "3 templates", "2 of 5 templates" while a search narrows the list, and the Free limit. */
export function templatesCountLabel({ shown, total, searching, atLimit }: { shown: number; total: number; searching: boolean; atLimit: boolean }) {
  const count = searching ? `${shown} of ${countWords(total, "template")}` : countWords(total, "template");
  return atLimit ? `${count} · Free plan limit reached` : count;
}

/** A template shows when its name or one of its Categories matches. */
export function filterTemplates(rows: readonly TemplateView[], search: string): TemplateView[] {
  const query = search.trim().toLowerCase();
  if (!query) return [...rows];
  return rows.filter((template) => template.name.toLowerCase().includes(query)
    || template.categories.some((category) => category.name.toLowerCase().includes(query)));
}

export function filterCategories(categories: readonly CategoryView[], search: string): CategoryView[] {
  const query = search.trim().toLowerCase();
  return query ? categories.filter((category) => category.name.toLowerCase().includes(query)) : [...categories];
}

/** The web's words for a template with no Categories to show. */
export function emptyCategoriesText({ readOnly, searching }: { readOnly: boolean; searching: boolean }) {
  if (searching) return "No categories match your search.";
  return readOnly ? "No categories in this template." : "No categories yet. Add one to set how its Nodes look.";
}

/** The web's confirm words (use-template-editor-actions.ts), confirm button "Delete forever". */
export function deleteTemplatesConfirm(count: number) {
  return {
    title: count === 1 ? "Delete this template forever?" : `Delete ${count} templates forever?`,
    message: "Their Categories go too. Nodes already placed in walkthroughs keep their look. This can\u2019t be undone.",
  };
}

export function deleteCategoriesConfirm(count: number) {
  return {
    title: count === 1 ? "Delete this Category forever?" : `Delete ${count} Categories forever?`,
    message: "This can\u2019t be undone.",
  };
}

/** A template someone else owns is skipped by Delete, and said so (web words). */
export function skippedDeleteReason(skipped: number) {
  return `${skipped} ${skipped === 1 ? "shared template wasn\u2019t" : "shared templates weren\u2019t"} deleted. Only a template\u2019s owner can delete it.`;
}

// ------------------------------------------------------------ Back swipe

/** Survey's useMobileEdgeSwipeBack.js numbers. */
export const EDGE_SWIPE = {
  zone: 24,
  claim: 12,
  minCommit: 64,
  maxCommit: 96,
  commitShare: 0.18,
  velocity: 0.35,
  settleMs: 250,
  /** cubic-bezier(0.32, 0.72, 0, 1) */
  curve: [0.32, 0.72, 0, 1] as const,
} as const;

export function edgeSwipeCommits(dx: number, vx: number, width: number): boolean {
  const distance = Math.min(EDGE_SWIPE.maxCommit, Math.max(EDGE_SWIPE.minCommit, width * EDGE_SWIPE.commitShare));
  return dx >= distance || vx > EDGE_SWIPE.velocity;
}

// ------------------------------------------------------------- Row swipe

/** Survey's swipeActions.js numbers. */
export const ROW_SWIPE = {
  block: 76,
  slop: 8,
  fullShare: 0.56,
  /** px per ms (900px/s). */
  fling: 0.9,
  springMs: 260,
  slideAwayMs: 400,
} as const;

export type SwipeOutcome = "open" | "shut" | "full";

/** Where a row settles when the finger lifts after moving it to `offset` (negative is left). */
export function swipeOutcome(offset: number, vx: number, actionsWidth: number, rowWidth: number, canFull: boolean): SwipeOutcome {
  const left = -offset;
  if (canFull && rowWidth > 0 && left > rowWidth * ROW_SWIPE.fullShare) return "full";
  if (vx < -ROW_SWIPE.fling) return "open";
  if (vx > ROW_SWIPE.fling) return "shut";
  return left > actionsWidth / 2 ? "open" : "shut";
}

/** Survey's SWIPE_FULL_HYSTERESIS: once past the full-swipe line, it stays past until the finger comes back this far. */
export const FULL_SWIPE_HYSTERESIS = 20;

/**
 * Whether a row slid to `offset` stands past its full-swipe line (the line
 * swipeOutcome reads), with Survey's hysteresis once it is past: the row
 * taps the phone each time this turns true (Survey's 8ms tick,
 * SwipeActionsRow.jsx:291), not while it stays there.
 */
export function fullSwipeArmed(offset: number, rowWidth: number, canFull: boolean, armed: boolean): boolean {
  if (!canFull || rowWidth <= 0) return false;
  const line = rowWidth * ROW_SWIPE.fullShare;
  return -offset > (armed ? line - FULL_SWIPE_HYSTERESIS : line);
}

// --------------------------------------------------------- Drag to reorder

/** Where a row dragged from `from` by `dy` points would land. */
export function dragTarget(from: number, dy: number, rowHeight: number, count: number): number {
  return Math.max(0, Math.min(count - 1, from + Math.round(dy / rowHeight)));
}

/** How far a neighbour slides to open the gap: one row up or down, or not at all. */
export function neighbourShift(index: number, from: number, to: number, rowHeight: number): number {
  if (from < to && index > from && index <= to) return -rowHeight;
  if (from > to && index >= to && index < from) return rowHeight;
  return 0;
}

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

/** Skeleton rows: widths that look like real rows, the same on every render. */
export const SKELETON_ROWS = [
  { title: 0.62, meta: 0.36 },
  { title: 0.72, meta: 0.3 },
  { title: 0.55, meta: 0.42 },
  { title: 0.68, meta: 0.34 },
  { title: 0.75, meta: 0.45 },
  { title: 0.58, meta: 0.38 },
] as const;

// -------------------------------------------------------------- Sharing

/**
 * What a share of one or more items says. Every item is tried; the note
 * names the ones that didn't go, so a retry can be aimed at them. Nothing
 * went: the dialog stays with the reason. Some went: it closes and says
 * "Shared 2 of 3".
 */
export function shareOutcomeText(
  outcomes: ReadonlyArray<{ name: string; reason: string | null }>,
  recipient: string,
): { ok: boolean; partial: boolean; text: string } {
  const failed = outcomes.filter((outcome) => outcome.reason !== null);
  const sent = outcomes.length - failed.length;
  if (failed.length === 0) {
    return { ok: true, partial: false, text: `Shared with ${recipient}. It waits under their Shared with me.` };
  }
  if (sent === 0) {
    return { ok: false, partial: false, text: outcomes.length === 1 ? failed[0]!.reason! : `None were shared. ${failed[0]!.reason}` };
  }
  const skipped = failed.map((outcome) => `“${outcome.name}” (${outcome.reason})`).join(", ");
  return { ok: true, partial: true, text: `Shared ${sent} of ${outcomes.length} with ${recipient}. Not shared: ${skipped}.` };
}

// ------------------------------------------------------------ Connection

/**
 * NetInfo calls its listener at once with the current state, then on each
 * change. Only a change from offline to online should read and send again.
 */
export function wentOnline(was: boolean | null | undefined, now: boolean | null | undefined): boolean {
  return was === false && now === true;
}

/**
 * Whether a NetInfo answer should read and send again: a change from offline
 * to online, or any connected answer while the tab is marked Offline (a
 * request failed though NetInfo never saw the connection go).
 */
export function readsAgainOnNet(
  was: boolean | null | undefined,
  now: boolean | null | undefined,
  markedOffline: boolean,
): boolean {
  return wentOnline(was, now) || (markedOffline && now === true);
}

// ------------------------------------------------------ Drag: edge scroll

/** Survey's list auto-scroll near an edge (SUITE-RULES Drag step 8). */
export const EDGE_SCROLL = { zone: 56, maxPerFrame: 14 } as const;

/**
 * How far a list scrolls this frame while a lifted row's finger is at
 * `pageY`: faster the nearer the edge, nothing away from it. Negative is up.
 */
export function edgeScrollSpeed(pageY: number, top: number, bottom: number, zone: number = EDGE_SCROLL.zone, max: number = EDGE_SCROLL.maxPerFrame): number {
  if (bottom - top <= zone * 2) return 0;
  if (pageY < top + zone) return -Math.ceil(max * Math.min(1, (top + zone - pageY) / zone));
  if (pageY > bottom - zone) return Math.ceil(max * Math.min(1, (pageY - (bottom - zone)) / zone));
  return 0;
}

/** A reorder from the screen reader's Move up / Move down: the new order, or null at an end. */
export function stepOrder<T>(items: readonly T[], index: number, step: -1 | 1): T[] | null {
  const to = index + step;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return null;
  return moveItem(items, index, to);
}
