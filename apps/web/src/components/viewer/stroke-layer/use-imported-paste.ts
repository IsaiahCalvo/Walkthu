import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import {
  importedPdfAnnotationEditScopeKey,
  useImportedPdfAnnotationEditPageScope,
} from "../pdf-imported-annotation-overlay-edit-context";
import { isModalDialogOpen, shouldIgnoreViewerHotkeyTarget } from "../viewer-hotkeys";
import {
  IMPORTED_PASTE_HINT, markClipboardCommand, readCopiedImportedMark, subscribeCopiedMarks,
} from "./mark-clipboard";

/**
 * Only a mounted destination in the same PDF can receive a paste. Refuse
 * ambiguous spreads instead of letting a visible neighbor consume the key.
 */
export function useImportedPaste(
  walkthroughId: string,
  ownsViewer: boolean,
  selecting: boolean,
  viewportRef?: RefObject<HTMLElement | null>,
) {
  const clipboard = useSyncExternalStore(subscribeCopiedMarks, readCopiedImportedMark, () => null);
  const local = ownsViewer && clipboard?.walkthroughId === walkthroughId ? clipboard : null;
  const scope = useImportedPdfAnnotationEditPageScope(local?.pageKey ?? "");
  const source = local && scope && importedPdfAnnotationEditScopeKey(scope) === local.scope
    ? local.pageKey : null;
  // Its time is the shared toast clock's (toast-stack.tsx, Survey's
  // TOAST_DURATION_MS): the toast row calls dismissNotice when it is up.
  const [notice, setNotice] = useState<{ message: string } | null>(null);
  const dismissNotice = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!ownsViewer) return;
    const show = (message: string) => setNotice({ message });
    const unsubscribe = subscribeCopiedMarks(() => {
      const copy = readCopiedImportedMark();
      if (copy?.walkthroughId === walkthroughId && copy.explicit) show(IMPORTED_PASTE_HINT);
      else setNotice(null);
    });
    const guard = (event: KeyboardEvent) => {
      if (!source || event.defaultPrevented || markClipboardCommand(event) !== "paste") return;
      if (shouldIgnoreViewerHotkeyTarget(event.target) ||
          shouldIgnoreViewerHotkeyTarget(document.activeElement) || isModalDialogOpen()) return;
      const viewport = viewportRef?.current;
      // In a spread, a different page may be under the pointer while the
      // old one is still marked active. Never write to the old page by accident.
      const underPointer = viewport?.querySelector<HTMLElement>("[data-page-key]:hover")?.dataset.pageKey;
      const active = viewport?.dataset.activePageKey;
      if (!underPointer && !active) return;
      const target = active || underPointer;
      const ambiguous = active && underPointer && active !== underPointer;
      const ready = Array.from(viewport?.querySelectorAll<HTMLElement>("[data-imported-paste-page]") ?? [])
        .some(node => node.dataset.importedPastePage === target);
      if (!ambiguous && ready && selecting) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      show(!selecting ? "Choose Select to paste this shape." : ambiguous ? "Select the destination sheet first." : "Open a sheet in the same PDF to paste.");
    };
    window.addEventListener("keydown", guard, true);
    return () => {
      unsubscribe();
      window.removeEventListener("keydown", guard, true);
    };
  }, [ownsViewer, selecting, source, viewportRef, walkthroughId]);

  return {
    source,
    notice: source ? notice?.message : null,
    /** A new value each time a notice is shown, so the clock starts again. */
    noticeKey: source ? notice : null,
    dismissNotice,
  };
}
