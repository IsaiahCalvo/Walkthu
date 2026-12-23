/**
 * Home's selection. Which rows a click picks is Survey's own code
 * (vendor/survey-home/documentSelection.js): change it in Survey, then sync.
 * The rest follows Survey's utils/disabledActions.js (KAL-932). Pure rules, so
 * tests pin them without a browser. Documents, Projects and Archive all pick rows this way:
 *
 *   - a plain click picks that one row (and previews it);
 *   - Shift-click picks the range from the last plain or Cmd/Ctrl click (the
 *     anchor) to the clicked row, in place of what was picked;
 *   - Cmd-click (Ctrl-click off a Mac) adds or takes away one row.
 *
 * In Select mode (the checkboxes) a plain click adds or takes away one row,
 * and Shift-click still picks a range.
 */

import {
  nextDocumentSelection,
  selectionModeFromEvent as surveySelectionMode,
  type SelectionMode,
} from "@/vendor/survey-home/documentSelection.js";

export { pruneSelection, selectAllCheckState } from "@/vendor/survey-home/documentSelection.js";
export type { SelectionMode };

/** Which rule a click asks for. In Select mode a plain click toggles. */
export function selectionModeFromEvent(
  event: Parameters<typeof surveySelectionMode>[0],
  selectMode = false,
): SelectionMode {
  const mode = surveySelectionMode(event);
  return selectMode && mode === "single" ? "toggle" : mode;
}

/** The selection after a click on `id`. */
export const nextSelection = nextDocumentSelection;

/** Every shown row, or none when every shown row is already picked. */
export function toggleAll(selected: ReadonlySet<string>, visibleIds: readonly string[]): Set<string> {
  return allPicked(selected, visibleIds) ? new Set() : new Set(visibleIds);
}

export function allPicked(selected: ReadonlySet<string>, visibleIds: readonly string[]): boolean {
  return visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
}

/**
 * The ids to flip to get from `current` to `next`, for a parent that only
 * offers "toggle one" (Home's Documents keep their picks in HomeTabContent).
 */
export function selectionToggles(current: ReadonlySet<string>, next: ReadonlySet<string>): string[] {
  const flips: string[] = [];
  for (const id of current) if (!next.has(id)) flips.push(id);
  for (const id of next) if (!current.has(id)) flips.push(id);
  return flips;
}

/**
 * One Select-mode action. Survey's rule (owner 2026-10-06): with nothing
 * picked every action is off and says what is missing; a selection that
 * can't take it says why. `can` is true, false or the reason in words.
 */
export function selectModeActionState(
  verb: string,
  label: string,
  { count, can = true }: { count: number; can?: boolean | string | null },
): { enabled: boolean; tooltip: string; reason: string | null } {
  if (!(count > 0)) return { enabled: false, tooltip: `Select something to ${verb}`, reason: null };
  if (can === false) {
    const reason = `Can’t ${verb} this selection`;
    return { enabled: false, tooltip: reason, reason };
  }
  if (typeof can === "string" && can) return { enabled: false, tooltip: can, reason: can };
  return { enabled: true, tooltip: label, reason: null };
}

/** "All" stays on whenever there is anything to pick. */
export function selectAllState(total: number, allSelected: boolean): { enabled: boolean; tooltip: string } {
  if (total === 0) return { enabled: false, tooltip: "Nothing to select" };
  return { enabled: true, tooltip: allSelected ? "Select none" : "Select all" };
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Undo toast words after documents went to Archive. */
export function archivedMessage(count: number, noun = "document"): string {
  if (count === 1) return noun === "document" ? "Moved to Archive" : `${noun[0].toUpperCase()}${noun.slice(1)} moved to Archive`;
  return `Moved ${plural(count, noun)} to Archive`;
}

/** Toast words after a Move or Copy to a project. */
export function projectChangeMessage(mode: "move" | "copy", count: number, projectName: string): string {
  const name = projectName.trim() || "the project";
  return `${mode === "move" ? "Moved" : "Copied"} ${plural(count, "document")} to ${name}`;
}

/**
 * Words for a batch that may half-work: "3 restored", "2 restored, 1 failed",
 * "Couldn't restore 2 documents".
 */
export function batchResultMessage(
  done: number,
  failed: number,
  { past, verb, noun = "document" }: { past: string; verb: string; noun?: string },
): string {
  if (done === 0 && failed > 0) return `Couldn’t ${verb} ${plural(failed, noun)}`;
  if (failed === 0) return `${plural(done, noun)} ${past}`;
  return `${done} ${past}, ${failed} failed`;
}

/** True for a key press meant for a field, a dialog or a menu, not the list. */
export function keyIsForSomethingElse(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (el?.closest?.("input, textarea, select, [contenteditable], [role='dialog'], [role='menu']")) return true;
  // While a modal dialog is open (a Move/Copy picker, a confirm, a sheet),
  // the list behind it takes no keys, wherever the focus is (as Survey).
  const doc = el?.ownerDocument ?? (typeof document === "undefined" ? null : document);
  return Boolean(doc?.querySelector("[role='dialog'][aria-modal='true'], [role='alertdialog']"));
}
