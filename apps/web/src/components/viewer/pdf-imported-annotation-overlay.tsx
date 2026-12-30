"use client";

import {
  clientPointToLocalFraction,
  screenDeltaToLocal,
  unturnedScreenSize,
  viewRotationOf,
} from "./page-view-rotation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
  isWalkthroughPdfAnnotationSelectionPayload,
} from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import { replaceMarkSelection } from "./selection/replace-mark-selection";
import { usePickPresence } from "./selection/pick-presence";
import { useSelectionMode } from "./selection/selection-mode";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { copyOrigin, samePdf } from "@/lib/imported-copy-origin";
import { editedImportedMark, importedMarkFacts } from "./selection/imported-mark-facts";
import { importedMarkPoints, importedQuickBarMark, importedToolFor, patchImportedPaint, resolveImportedPaint, savedImportedPaint, supportsImportedPaint, withImportedMarkPoints } from "./selection/imported-mark-paint";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import {
  importedPdfAnnotationEditScopeKey,
  useImportedPdfAnnotationEditPageScope,
  type ImportedPdfHistoryCommand,
} from "./pdf-imported-annotation-overlay-edit-context";
import {
  PdfImportedAnnotationItem,
  PdfImportedAnnotationMoveGrip,
  PdfImportedAnnotationSelectionBox,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  clampImportedAnnotationToPage,
  framedImportedAnnotation,
  importedAnnotationGeometryChanged,
  importedAnnotationPickBox,
  isImportedTextMarkup,
  importedAnnotationAngleForPoint,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";
import { isModalDialogOpen, shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useViewerActiveState } from "./viewer-active-state";
import { useViewerHistory } from "./viewer-history";
import { useIsReadonly } from "./viewer-mode";
import { hasBlockingEscapeOverlay } from "./use-viewer-tool-state";
import { cryptoRandomUuid } from "./stroke-layer/use-stroke-annotation-actions";
import {
  clampPickMove,
  holdPick,
  pickedOn,
  publishPick,
  registerPickMover,
  unionPickBox,
  usePickedOn,
  type PickBox,
  type PickMover,
} from "./selection/pick-move";
import { pdfPickGripHeld } from "./selection/pdf-pick-grip";
import { isRightAngle } from "./selection/group-transform";
import { IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH } from "@/lib/imported-pdf-annotation-edit-contract";
import { POLY_SIDE_REACH_PX } from "./selection/poly-vertex-handles";
import { suiteHandleScale } from "./selection/selection-handle-look";
import { useVertexPick } from "./selection/use-vertex-pick";
import type { MarkPointEdits } from "./imported-mark-point-handles";
import { insertPolyPoint, nearestPolySide, type EditablePoly } from "./stroke-layer/poly-edit";
import { moveLineHandle } from "./stroke-layer/line-edit";
import { markSnapPoints, snapDrawnPoint } from "./stroke-layer/draw-snap";
import { DrawSnapMark } from "./stroke-layer/draw-snap-mark";
import type { DrawSnapTarget } from "@/vendor/survey-viewer/src/utils/drawSnap.js";
import { planSnapIndex } from "@/lib/plan-snap";
import { readMarkSnapping } from "./selection/mark-snapping";
import type { XY } from "@/lib/appearance-paths";
import { readMarkups } from "./markups/markups-store";
import { setPropertiesPanelOpen } from "./properties-panel/properties-panel-store";
import { isWebFeatureOn } from "@/lib/release-channel";
import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

import { sortedImportedMarks, movedImportedOrder, zOrderDirectionForKey, type ImportedShapeMove } from "@/lib/imported-shape-order";
import { MARK_COPY_STEP_PT, markClipboardCommand, pasteRepeatPt, copyImportedMark, readCopiedImportedMark, subscribeCopiedMarks } from "./stroke-layer/mark-clipboard";
import { usePanClicks } from "./selection/use-pan-clicks";
import { ImportedShapeMenu, type ImportedShapeCommand } from "./selection/imported-shape-menu";
import type { QuickBarStylePatch } from "./selection/selection-quick-bar";
import type { ColourChangeMeta } from "./markup-style-controls";
import type { ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { usePhoneLayout } from "@/lib/phone-layout";
import { isBrowserFingerPress, longPressMayArm, useTouchLongPress, type LongPress } from "./touch-long-press";
import { requestImportedShapeComments } from "./comments/comments-store";
import { TOAST_ACTION, TOAST_ERROR } from "../toast-look";
import { StackedToast } from "../toast-stack";

function mergeImportedAnnotationSelection(
  current: ReadonlySet<string>,
  incoming: string[],
  selectionMode: PdfImportedAnnotationSelectionMode = "replace",
) {
  if (selectionMode === "add") {
    const next = new Set(current);
    for (const id of incoming) next.add(id);
    return Array.from(next);
  }
  if (selectionMode === "subtract") {
    const next = new Set(current);
    for (const id of incoming) next.delete(id);
    return Array.from(next);
  }
  return incoming;
}

// Neighboring pages stay mounted for preloading and also receive window keys.
function pageInView(layer: HTMLElement | null) {
  if (!layer) return false;
  const viewport = layer.closest('[data-testid="viewer-viewport"]');
  if (!viewport) return true;
  const view = viewport.getBoundingClientRect();
  const page = layer.getBoundingClientRect();
  return page.right > view.left && page.left < view.right &&
    page.bottom > view.top && page.top < view.bottom;
}

function isImportedAnnotationEditKey(key: string) {
  return (
    key === "Delete" ||
    key === "Backspace" ||
    key === "[" ||
    key === "]"
  );
}

type DragMode = ImportedAnnotationDragMode | "point";
type Reshape = (e: ReactPointerEvent<Element>) => PdfImportedAnnotation | null;

type ImportedChange = (annotation: PdfImportedAnnotation) => PdfImportedAnnotation;

/** A change shown on some marks before it is saved: the one being dragged, and those waiting their turn. */
type ShownChange = { key: string; ids: ReadonlySet<string>; apply: ImportedChange };
const HELD = "held";

type QueuedEdit =
  | { annotationId: string; apply: ImportedChange }
  | { create: PdfImportedAnnotation; onCreate: () => void }
  | {
      /** Several marks changed at once, in one Undo step. */
      ids: ReadonlySet<string>;
      apply: ImportedChange;
      /** New marks, made in the same step. */
      copies?: readonly PdfImportedAnnotation[];
      groupId: string;
      /** The change is on the marks themselves now, or will never be. */
      onTaken: () => void;
      onSaved: (command: ImportedPdfHistoryCommand | null) => void;
    };

// One empty set, so that a drag in progress is not started afresh by each render.
const NO_IDS: ReadonlySet<string> = new Set();

/** Under the drawn marks at rest (z-5 in stroke-layer.tsx). */
const IMPORTED_MARKS_Z = 4;

export function PdfImportedAnnotationOverlay({
  sourcePageIndex,
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  annotationAppearances = new Map(),
  unsupportedAppearanceIds = NO_IDS,
  paintedByPageIds = NO_IDS,
  selectedAnnotationId,
  selectedAnnotationIds,
  onSelect,
  onSelectionChange,
  onAnnotationsChange,
}: {
  sourcePageIndex?: number;
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  annotationAppearances?: ReadonlyMap<
    string,
    PdfImportedAnnotationAppearance
  >;
  unsupportedAppearanceIds?: ReadonlySet<string>;
  /** Marks the page itself draws, such as highlights: here they are only picked. */
  paintedByPageIds?: ReadonlySet<string>;
  selectedAnnotationId?: string | null;
  selectedAnnotationIds?: ReadonlySet<string>;
  onSelect?: (id: string | null) => void;
  onSelectionChange?: (ids: string[]) => void;
  onAnnotationsChange: (annotations: PdfImportedAnnotation[]) => void;
}) {
  const activeViewer = useViewerActiveState();
  const isReadonly = useIsReadonly();
  const editScope = useImportedPdfAnnotationEditPageScope(pageKey);
  const ownsActiveViewer =
    activeViewer.isActive && Boolean(activeViewer.walkthroughId);
  const layerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: DragMode;
    /** One of its points is held: the mark as it is with the point here. Null leaves it as it was. */
    reshape?: Reshape;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startAnnotation: PdfImportedAnnotation;
    /** The mark as it was saved: a letting go puts it back. */
    saved: PdfImportedAnnotation;
    previewAnnotation: PdfImportedAnnotation;
    /** A press on one of several picked things moves them all. */
    group: { box: PickBox; others: PickMover | null } | null;
  } | null>(null);
  const suppressNextLayerClickRef = useRef(false);
  // The click that ends a drag of the whole pick must not pick one mark alone.
  const groupDraggedRef = useRef(false);
  const [capturedHandle, setCapturedHandle] = useState<DragMode | null>(null);
  // What a dragged point landed on.
  const [pointSnap, setPointSnap] = useState<{ target: DrawSnapTarget; screenToLocal: number } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; touch: boolean } | null>(null);
  const phone = usePhoneLayout();
  const clipboard = useSyncExternalStore(subscribeCopiedMarks, readCopiedImportedMark, () => null);
  const annotationsRef = useRef(annotations);
  useLayoutEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  // Pan picks with a click too, and moves what is picked, as for drawings.
  const panning = ownsActiveViewer && activeTool === "pan";
  const interactive = panning || (ownsActiveViewer && activeTool === "select");
  const safeUserScale = Number.isFinite(userScale) && userScale > 0 ? userScale : 1;
  const pageWidth = width / safeUserScale;
  const pageHeight = height / safeUserScale;

  const replaceAnnotation = useCallback(
    (nextAnnotation: PdfImportedAnnotation) => {
      const next = annotationsRef.current.map((candidate) =>
        candidate.id === nextAnnotation.id ? nextAnnotation : candidate,
      );
      if (nextAnnotation.copySourceId && !next.some(item => item.id === nextAnnotation.id)) next.push(nextAnnotation);
      annotationsRef.current = next;
      onAnnotationsChange(next);
    },
    [onAnnotationsChange],
  );
  const applyPersistedEdits = useCallback(
    (edits: Parameters<typeof applyImportedPdfAnnotationEdits>[1]) => {
      const next = applyImportedPdfAnnotationEdits(
        annotationsRef.current,
        edits,
        pageWidth,
        pageHeight,
      );
      annotationsRef.current = next;
      onAnnotationsChange(next);
    },
    [onAnnotationsChange, pageHeight, pageWidth],
  );
  const editActions = useImportedAnnotationEditActions({
    scope: editScope,
    pageWidth,
    pageHeight,
    rollbackAnnotation: replaceAnnotation,
    applyPersistedEdits,
  });
  const editActionsRef = useRef(editActions);
  useEffect(() => {
    editActionsRef.current = editActions;
  }, [editActions]);
  const [shownChanges, setShownChanges] = useState<readonly ShownChange[]>([]);
  const { track } = useViewerHistory();
  const keyboardEditQueueRef = useRef<QueuedEdit[]>([]);
  const clearQueuedEdits = useCallback(() => {
    const dropped = keyboardEditQueueRef.current;
    keyboardEditQueueRef.current = [];
    for (const edit of dropped) {
      if (!("ids" in edit)) continue;
      edit.onTaken();
      edit.onSaved(null);
    }
  }, []);
  const keyboardEditGenerationRef = useRef(0);
  const drainingKeyboardEditsRef = useRef(false);
  const drainKeyboardEdits = useCallback(async () => {
    if (drainingKeyboardEditsRef.current) return;
    const generation = keyboardEditGenerationRef.current;
    drainingKeyboardEditsRef.current = true;
    try {
      while (keyboardEditQueueRef.current.length > 0) {
        if (keyboardEditGenerationRef.current !== generation) break;
        // A drag's save may still be on its way: this one starts from its result.
        const saving = editActionsRef.current.inFlight();
        if (saving) {
          await saving;
          continue;
        }
        const queued = keyboardEditQueueRef.current.shift()!;
        if ("ids" in queued) {
          const changes = annotationsRef.current.flatMap((before) => {
            if (!queued.ids.has(before.id) || before.hidden) return [];
            const after = queued.apply(before);
            return before.style !== after.style || importedAnnotationGeometryChanged(before, after) ? [{ before, after }] : [];
          });
          for (const after of queued.copies ?? []) changes.push({ before: { ...after, hidden: true }, after });
          for (const { after } of changes) replaceAnnotation(after);
          queued.onTaken();
          const command = changes.length > 0
            ? await editActionsRef.current.commitEdits(changes, queued.groupId)
            : null;
          queued.onSaved(command);
          if ((changes.length > 0 && !command) || keyboardEditGenerationRef.current !== generation) {
            clearQueuedEdits();
            break;
          }
          continue;
        }
        const creating = "create" in queued;
        const before = creating ? { ...queued.create, hidden: true } :
          annotationsRef.current.find(annotation => annotation.id === queued.annotationId);
        if (!before || (!creating && before.hidden) || unsupportedAppearanceIds.has(before.copySourceId ?? before.id)) continue;
        const after = creating ? queued.create : queued.apply(before);
        if (before.style === after.style && !importedAnnotationGeometryChanged(before, after)) continue;
        replaceAnnotation(after);
        if (creating) queued.onCreate();
        const saved = await editActionsRef.current.commitEdit({ before, after });
        if (
          !saved ||
          keyboardEditGenerationRef.current !== generation
        ) {
          clearQueuedEdits();
          break;
        }
      }
    } finally {
      drainingKeyboardEditsRef.current = false;
    }
  }, [clearQueuedEdits, replaceAnnotation, unsupportedAppearanceIds]);
  /** Changes several marks as one Undo step; saves already on their way go first. */
  const changeTogether = useCallback(
    (ids: readonly string[], apply: ImportedChange, groupId: string) => {
      const waiting: ShownChange[] = [];
      for (let from = 0; from < ids.length; from += IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH) {
        const part = new Set(ids.slice(from, from + IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH));
        const key = cryptoRandomUuid();
        waiting.push({ key, ids: part, apply });
        void track(
          "importedPdf",
          () => new Promise<ImportedPdfHistoryCommand | null>((onSaved) => {
            keyboardEditQueueRef.current.push({
              ids: part,
              apply,
              groupId,
              onTaken: () => setShownChanges((shown) => shown.filter((change) => change.key !== key)),
              onSaved,
            });
          }),
          { groupId },
        );
      }
      setShownChanges((shown) => [...shown.filter((change) => change.key !== HELD), ...waiting]);
      void drainKeyboardEdits();
    },
    [drainKeyboardEdits, track],
  );

  const createTogether = useCallback(
    (copies: readonly PdfImportedAnnotation[], groupId: string) => {
      for (let from = 0; from < copies.length; from += IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH) {
        const part = copies.slice(from, from + IMPORTED_PDF_ANNOTATION_EDIT_MAX_BATCH);
        void track(
          "importedPdf",
          () => new Promise<ImportedPdfHistoryCommand | null>((onSaved) => {
            keyboardEditQueueRef.current.push({
              ids: new Set(), apply: (annotation) => annotation, copies: part, groupId, onTaken: () => {}, onSaved,
            });
          }),
          { groupId },
        );
      }
      void drainKeyboardEdits();
    },
    [drainKeyboardEdits, track],
  );

  // One paint change for the quick bar.
  // A drag in the picker shows on the mark and saves once, on release.
  const restyleStartRef = useRef<PdfImportedAnnotation | null>(null);
  const restyle = (annotation: PdfImportedAnnotation, patch: QuickBarStylePatch<ImportedLineStyle>, meta?: ColourChangeMeta) => {
    const original = annotationAppearances.get(annotation.copySourceId ?? annotation.id)?.originalPaint;
    const start = restyleStartRef.current?.id === annotation.id ? restyleStartRef.current : annotation;
    if (meta?.phase === "preview") {
      restyleStartRef.current = start;
      replaceAnnotation(patchImportedPaint(start, original, patch));
      return;
    }
    if (restyleStartRef.current) {
      restyleStartRef.current = null;
      replaceAnnotation(start);
    }
    keyboardEditQueueRef.current.push({ annotationId: annotation.id, apply: (next) => patchImportedPaint(next, original, patch) });
    void drainKeyboardEdits();
  };
  const canEdit =
    interactive &&
    !isReadonly &&
    editScope !== null &&
    editActions.status !== "saving";
  const keyboardEditOwnershipKey =
    ownsActiveViewer && editScope && activeViewer.walkthroughId === editScope.walkthroughId
      ? importedPdfAnnotationEditScopeKey(editScope)
      : null;
  const accepts = useCallback((clip: ReturnType<typeof readCopiedImportedMark>) =>
    !!keyboardEditOwnershipKey && !!clip && (clip.scope === keyboardEditOwnershipKey ||
      !!(editScope && clip.origin && samePdf(clip.origin, editScope))), [editScope, keyboardEditOwnershipKey]);
  const canPasteHere = accepts(clipboard);
  useEffect(
    () => () => {
      keyboardEditGenerationRef.current += 1;
      clearQueuedEdits();
    },
    [clearQueuedEdits, keyboardEditOwnershipKey],
  );

  /** Puts back what a drag was moving. */
  const cancelDrag = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;
    setPointSnap(null);
    if (drag.group) {
      moverRef.current?.cancel();
      drag.group.others?.cancel();
    } else {
      replaceAnnotation(drag.saved);
    }
    setCapturedHandle(null);
  }, [replaceAnnotation]);
  useEffect(() => {
    if (canEdit) return;
    cancelDrag();
    suppressNextLayerClickRef.current = false;
  }, [canEdit, cancelDrag]);
  const effectiveSelectedAnnotationIds = useMemo(
    () =>
      selectedAnnotationIds ??
      new Set(selectedAnnotationId ? [selectedAnnotationId] : []),
    [selectedAnnotationId, selectedAnnotationIds],
  );
  usePickPresence(effectiveSelectedAnnotationIds, ownsActiveViewer);
  const shownAnnotations = useMemo(
    () => shownChanges.reduce<PdfImportedAnnotation[]>(
      (shown, change) => shown.map((annotation) => change.ids.has(annotation.id) ? change.apply(annotation) : annotation),
      annotations,
    ),
    [annotations, shownChanges],
  );
  const orderedAnnotations = useMemo(
    () => sortedImportedMarks(shownAnnotations),
    [shownAnnotations],
  );
  const visibleAnnotations = useMemo(() => orderedAnnotations.map(entry => entry.annotation), [orderedAnnotations]);
  const menuAnnotation = visibleAnnotations.find(annotation => annotation.id === menu?.id);
  const annotationIdsOnPage = useMemo(
    () => new Set(visibleAnnotations.map((annotation) => annotation.id)),
    [visibleAnnotations],
  );
  const selectedAnnotations = visibleAnnotations.filter((annotation) =>
    effectiveSelectedAnnotationIds.has(annotation.id),
  );
  // What is picked here and in the mark layer shares one frame and one bar
  // (Survey), which the mark layer draws (selection/pick-move.ts).
  const walkId = activeViewer.walkthroughId ?? "";
  const marksPicked = usePickedOn(walkId, "marks", pageKey).count;
  const nodesPickedHere = usePickedOn(walkId, "nodes", pageKey).count;
  const pickedTogether = interactive && selectedAnnotations.length + marksPicked > 1;
  const originalPaintOf = (annotation: PdfImportedAnnotation) =>
    annotationAppearances.get(annotation.copySourceId ?? annotation.id)?.originalPaint;
  const picksHere = interactive && !isReadonly && editScope !== null && selectedAnnotations.length > 0;
  const summary = picksHere
    ? {
        count: selectedAnnotations.length,
        ids: selectedAnnotations.map(({ id }) => id),
        box: unionPickBox(selectedAnnotations.map((annotation) => importedAnnotationPickBox(annotation, pageWidth, pageHeight))),
        locked: selectedAnnotations.some((annotation) => Boolean(annotation.style?.locked)),
        transformable: selectedAnnotations.every((annotation) =>
          !annotation.style?.locked && !isImportedTextMarkup(annotation.subtype) &&
          !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)),
        slanted: selectedAnnotations.some((annotation) => !isRightAngle(annotation.rotation)),
        dragging: capturedHandle !== null,
        paint: selectedAnnotations.flatMap((annotation) => importedQuickBarMark(annotation, originalPaintOf(annotation)) ?? []),
        copyable: true,
        panel: {
          pageKey,
          marks: selectedAnnotations.map((annotation) => importedMarkFacts(
            annotation,
            originalPaintOf(annotation),
            { width: pageWidth, height: pageHeight },
            !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id),
          )),
        },
      }
    : null;
  useLayoutEffect(() => {
    if (walkId) publishPick(walkId, "imported", pageKey, summary);
  });
  useLayoutEffect(() => {
    if (!walkId) return;
    return () => publishPick(walkId, "imported", pageKey, null);
  }, [pageKey, walkId]);

  // One picked line, polyline or polygon has dots on its points; a double click
  // puts the box round it instead, as on your own marks.
  const [boxEdit, setBoxEdit] = useState<string | null>(null);
  const lone = picksHere && !pickedTogether ? selectedAnnotations[0]! : null;
  const boxEditing = Boolean(boxEdit && lone?.id === boxEdit && activeTool === "select");
  const pointShape = lone && !boxEditing && !lone.style?.locked && !unsupportedAppearanceIds.has(lone.copySourceId ?? lone.id)
    ? importedMarkPoints(lone)
    : null;
  // The box hugs the shape's points; the PDF's own box can be far wider (Survey).
  const huggedFrame = (annotation: PdfImportedAnnotation) => {
    const points = annotation.rotation ? null : importedMarkPoints(annotation)?.points;
    return (points && withImportedMarkPoints(annotation, originalPaintOf(annotation), points, pageWidth, pageHeight)) ?? annotation;
  };
  const boxFrame = boxEditing && lone ? huggedFrame(lone) : null;
  // Picked with your own marks, the mark layer's grip moves them all.
  const gripMarks = picksHere && marksPicked === 0
    ? selectedAnnotations.filter((annotation) =>
        !annotation.style?.locked && !isImportedTextMarkup(annotation.subtype) &&
        !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id))
    : [];
  // Beside a rotate handle the grip is drawn with it (KAL-1063): on one mark's
  // own box, or by the mark layer, which frames a pick of several.
  const boxTurns = Boolean(lone && gripMarks.length === 1 && !pointShape);
  const groupTurns = Boolean(pickedTogether && activeTool === "select" && summary?.transformable);
  useEffect(() => {
    if (!boxEdit || boxEditing) return;
    const frame = requestAnimationFrame(() => setBoxEdit(null));
    return () => cancelAnimationFrame(frame);
  }, [boxEdit, boxEditing]);
  const polyShape: EditablePoly | null = pointShape && pointShape.kind !== "line"
    ? { kind: pointShape.kind, points: pointShape.points }
    : null;
  const vertexPick = useVertexPick(lone && polyShape ? lone.id : null, (annotationId, change) => {
    keyboardEditQueueRef.current.push({ annotationId, apply: (current) => {
      const shape = importedMarkPoints(current);
      const next = shape && shape.kind !== "line" ? change({ kind: shape.kind, points: shape.points }) : null;
      return (next && withImportedMarkPoints(current, originalPaintOf(current), next.points, pageWidth, pageHeight)) ?? current;
    } });
    void drainKeyboardEdits();
  });
  const pointMenuOpen = vertexPick.menu !== null;

  // Escape drops the pick, as for drawings; during a drag it puts the marks
  // back and keeps them picked (Survey). It goes before the viewer's own
  // Escape, which would switch to Pan and leave the pick behind.
  const hasPick = interactive && selectedAnnotations.length > 0;
  useEffect(() => {
    if (!hasPick || !walkId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      // The grip of a pick of several puts them back itself.
      if (pdfPickGripHeld()) return;
      if (dragRef.current) {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelDrag();
        return;
      }
      // It closes a point's menu first (use-vertex-pick.ts), then the box.
      if (pointMenuOpen) return;
      if (event.defaultPrevented || shouldIgnoreViewerHotkeyTarget(event.target) || hasBlockingEscapeOverlay()) return;
      event.preventDefault();
      if (boxEditing) {
        event.stopImmediatePropagation();
        setBoxEdit(null);
        return;
      }
      replaceMarkSelection(walkId, { importedIds: [], pageKey });
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [boxEditing, cancelDrag, hasPick, pageKey, pointMenuOpen, walkId]);

  const pickedRef = useRef<PdfImportedAnnotation[]>([]);
  useLayoutEffect(() => {
    pickedRef.current = selectedAnnotations.filter((annotation) =>
      !annotation.style?.locked && !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id));
  });
  const paintSourceRef = useRef(originalPaintOf);
  useLayoutEffect(() => {
    paintSourceRef.current = originalPaintOf;
  });
  const moverRef = useRef<PickMover | null>(null);
  const canMovePick = interactive && !isReadonly && editScope !== null;
  useLayoutEffect(() => {
    if (!canMovePick || !walkId) return;
    let held: PdfImportedAnnotation[] = [];
    const movedBy = (dx: number, dy: number): ImportedChange => (annotation) =>
      movedImportedAnnotation(annotation, dx * pageWidth, dy * pageHeight, pageWidth, pageHeight);
    const framedBy = (change: Parameters<NonNullable<PickMover["previewFrame"]>>[0], page: { w: number; h: number }): ImportedChange => {
      const k = pageWidth / page.w;
      const here = change.kind === "resize"
        ? { ...change, anchorX: change.anchorX * k, anchorY: change.anchorY * k }
        : change.kind === "rotate"
          ? { ...change, cx: change.cx * k, cy: change.cy * k }
          : change;
      return (annotation) => framedImportedAnnotation(annotation, here, pageWidth, pageHeight) ?? annotation;
    };
    const show = (apply: ImportedChange | null) => {
      const ids = new Set(held.map(({ id }) => id));
      setShownChanges((shown) => {
        const waiting = shown.filter((change) => change.key !== HELD);
        if (!apply) return waiting.length === shown.length ? shown : waiting;
        return [...waiting, { key: HELD, ids, apply }];
      });
    };
    const letGo = () => {
      const ids = held.map(({ id }) => id);
      held = [];
      return ids;
    };
    const mover: PickMover = {
      begin() {
        // A drag here already holds them.
        if (dragRef.current) return null;
        held = pickedRef.current.filter((annotation) => !isImportedTextMarkup(annotation.subtype));
        return unionPickBox(held.map((annotation) => importedAnnotationPickBox(annotation, pageWidth, pageHeight)));
      },
      preview: (dx, dy) => show(movedBy(dx, dy)),
      drop(dx, dy, groupId) {
        const ids = letGo();
        if (ids.length === 0 || (dx === 0 && dy === 0)) show(null);
        else changeTogether(ids, movedBy(dx, dy), groupId);
      },
      cancel() {
        letGo();
        show(null);
      },
      previewFrame(change, page) {
        const apply = framedBy(change, page);
        if (held.some((annotation) => apply(annotation) === annotation)) return false;
        show(apply);
        return true;
      },
      dropFrame(change, page, groupId) {
        const ids = letGo();
        if (ids.length > 0) changeTogether(ids, framedBy(change, page), groupId);
      },
      remove(groupId) {
        const ids = pickedRef.current.map(({ id }) => id);
        if (ids.length === 0) return;
        changeTogether(ids, (annotation) => ({ ...annotation, hidden: true }), groupId);
        // Undo brings them back unpicked, as Survey does.
        replaceMarkSelection(walkId, { importedIds: [], pageKey });
      },
      restyle(patch, groupId) {
        held = patch ? pickedRef.current.filter((mark) => supportsImportedPaint(mark) && !mark.style?.locked) : [];
        const apply: ImportedChange | null = patch
          ? (annotation) => patchImportedPaint(annotation, paintSourceRef.current(annotation), patch)
          : null;
        if (!apply || !groupId) {
          show(apply);
          return;
        }
        changeTogether(letGo(), apply, groupId);
      },
      edit(change, groupId) {
        const ids = pickedRef.current.map(({ id }) => id);
        const page = { width: pageWidth, height: pageHeight };
        if (ids.length === 0) return;
        changeTogether(ids, (annotation) => editedImportedMark(annotation, change, paintSourceRef.current(annotation), page), groupId);
      },
      duplicate(dx, dy, groupId) {
        const top = sortedImportedMarks(annotationsRef.current).at(-1)?.rank ?? 0;
        const copies = pickedRef.current.map((annotation, index) =>
          clampImportedAnnotationToPage({
            ...annotation,
            id: `copy:${cryptoRandomUuid()}`,
            copySourceId: annotation.copySourceId ?? annotation.id,
            left: annotation.left + dx * pageWidth,
            top: annotation.top + dy * pageHeight,
            hidden: false,
            editRevision: 0,
            style: { ...annotation.style, locked: false, order: top + 1024 * (index + 1) },
          }, pageWidth, pageHeight));
        if (copies.length > 0) createTogether(copies, groupId);
        // Survey picks the copies. This leaves the drawings' own pick alone.
        return () => dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
          walkthroughId: walkId, pageKey, annotationIds: copies.map(({ id }) => id),
        });
      },
    };
    moverRef.current = mover;
    const unregister = registerPickMover(walkId, "imported", pageKey, mover);
    return () => {
      mover.cancel();
      moverRef.current = null;
      unregister();
    };
  }, [canMovePick, changeTogether, createTogether, pageHeight, pageKey, pageWidth, walkId]);

  const { showImportedShape } = useSelectionMode();
  const pickedSubtype = interactive && !isReadonly && selectedAnnotations.length === 1
    ? selectedAnnotations[0]?.subtype.toLowerCase()
    : null;
  const pickedShape = pickedSubtype ? importedToolFor(pickedSubtype) : null;
  useLayoutEffect(() => {
    if (!pickedShape) return;
    showImportedShape(pageKey, pickedShape);
    return () => showImportedShape(pageKey, null);
  }, [pageKey, pickedShape, showImportedShape]);

  const primarySelectedAnnotationId =
    selectedAnnotationId ??
    effectiveSelectedAnnotationIds.values().next().value ??
    null;

  const setSelectionFromExternal = useCallback((ids: string[]) => {
    if (onSelectionChange) {
      onSelectionChange(ids);
      return;
    }
    onSelect?.(ids[0] ?? null);
  }, [onSelect, onSelectionChange]);

  const selectImportedAnnotations = useCallback(
    (
      ids: string[],
      detail: {
        subtype?: string | null;
        selectionMode?: PdfImportedAnnotationSelectionMode;
      } = {},
    ) => {
      const walkthroughId = activeViewer.walkthroughId;
      if (!ownsActiveViewer || !walkthroughId) return;
      const { selectionMode = "replace", ...rest } = detail;
      if (ids.length && selectionMode === "replace") {
        replaceMarkSelection(walkthroughId, { importedIds: ids, pageKey, ...rest });
        return;
      }
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId,
        annotationIds: ids,
        pageKey,
        ...rest,
        ...(selectionMode === "replace" ? {} : { selectionMode }),
      });
    },
    [activeViewer.walkthroughId, ownsActiveViewer, pageKey],
  );

  // iOS Safari sends no contextmenu for a held finger, so a still hold on a
  // PDF's own mark opens the same menu the right click does
  // (Survey's long press, touch-long-press.ts).
  const pressedShapeRef = useRef<{ id: string; subtype: string } | null>(null);
  const openSideMenuRef = useRef(openSideMenu);
  useEffect(() => {
    openSideMenuRef.current = openSideMenu;
  });
  const shapeLongPress = useTouchLongPress(
    useCallback(
      (press: LongPress) => {
        const pressed = pressedShapeRef.current;
        if (!pressed) return;
        if (openSideMenuRef.current({ x: press.x, y: press.y, touch: true })) return;
        selectImportedAnnotations([pressed.id], { subtype: pressed.subtype });
        setMenu({ id: pressed.id, x: press.x, y: press.y, touch: true });
      },
      [selectImportedAnnotations],
    ),
  );

  usePanClicks(panning, layerRef, (id, event) => {
    if (id) {
      const subtype = annotationsRef.current.find((annotation) => annotation.id === id)?.subtype ?? null;
      selectImportedAnnotations([id], { subtype, selectionMode: event.altKey ? "subtract" : event.shiftKey ? "add" : "replace" });
    } else if (selectedAnnotations.length > 0 && !event.shiftKey && !event.altKey) {
      selectImportedAnnotations([]);
    }
  });

  const arrange = useCallback((id: string, direction: ImportedShapeMove) => {
    keyboardEditQueueRef.current.push({ annotationId: id, apply: current => {
      if (current.style?.locked) return current;
      const sorted = sortedImportedMarks(annotationsRef.current);
      const order = movedImportedOrder(sorted, sorted.findIndex(entry => entry.annotation.id === id), direction);
      return order === null ? current : { ...current, style: { ...current.style, order } };
    } });
    void drainKeyboardEdits();
  }, [drainKeyboardEdits]);

  const runShapeCommand = useCallback((command: ImportedShapeCommand, annotation?: PdfImportedAnnotation,
    at?: { xPct: number; yPct: number } | null) => {
    if (!keyboardEditOwnershipKey || !editScope || !interactive || isReadonly) return;
    if (!canEdit && !drainingKeyboardEditsRef.current) return;
    const clip = readCopiedImportedMark();
    const source = command === "paste"
      ? (accepts(clip) ? clip?.annotation : undefined)
      : annotation;
    if (!source) return;
    const pageIndex = sourcePageIndex ?? editScope.pageIndex;
    const copy = (annotation: PdfImportedAnnotation) => copyImportedMark({
      scope: keyboardEditOwnershipKey, walkthroughId: editScope.walkthroughId, pageKey, annotation,
      origin: annotation.copyOrigin || pageIndex <= 9999 ? copyOrigin({ ...editScope, pageIndex }, annotation) : undefined,
      paint: savedImportedPaint(resolveImportedPaint(annotation, annotationAppearances.get(annotation.copySourceId ?? annotation.id)?.originalPaint)),
      explicit: command === "copy" || command === "cut",
    });
    if (command === "copy" || command === "cut") {
      if (command === "cut" && source.style?.locked) return;
      copy(source);
      if (command === "copy") return;
    }
    if (command === "duplicate" || command === "paste") {
      const cross = command === "paste" && clip?.scope !== keyboardEditOwnershipKey ? clip : null;
      const scale = source.metadata.viewportScale ?? 1;
      const offset = MARK_COPY_STEP_PT * scale;
      const past = command === "paste" && at
        ? pasteRepeatPt(pageKey, at, { width: pageWidth / scale, height: pageHeight / scale }) * scale
        : 0;
      const lastRank = orderedAnnotations.at(-1)?.rank ?? 0;
      const next = clampImportedAnnotationToPage({
        ...source,
        id: `copy:${crypto.randomUUID()}`,
        copySourceId: source.copySourceId ?? source.id,
        ...(cross ? { copyOrigin: cross.origin } : {}),
        left: at ? at.xPct * pageWidth + past : source.left + offset,
        top: at ? at.yPct * pageHeight + past : source.top + offset,
        hidden: false, editRevision: 0,
        style: { ...source.style, ...cross?.paint, locked: false, order: lastRank + 1024 },
      }, pageWidth, pageHeight);
      if (command === "paste" && !at) copy(next);
      keyboardEditQueueRef.current.push({
        create: next,
        onCreate: () => selectImportedAnnotations([next.id], { subtype: next.subtype }),
      });
      void drainKeyboardEdits();
      return;
    }
    if (command !== "lock" && source.style?.locked) return;
    if (command !== "lock") selectImportedAnnotations([]);
    keyboardEditQueueRef.current.push({annotationId: source.id, apply: current =>
      command === "lock" ? {...current, style: {...current.style, locked: !current.style?.locked}}
        : {...current, hidden: true}});
    void drainKeyboardEdits();
  }, [accepts, sourcePageIndex, annotationAppearances, canEdit, editScope, interactive, isReadonly, pageKey, keyboardEditOwnershipKey, orderedAnnotations, pageWidth, pageHeight, selectImportedAnnotations, drainKeyboardEdits]);

  useEffect(() => addWalkthroughEventListener("walkthrough.pdfAnnotations.paste.requested", ({ detail }) => {
    if (detail.walkthroughId === editScope?.walkthroughId && detail.pageKey === pageKey)
      runShapeCommand("paste", undefined, detail.at);
  }), [editScope?.walkthroughId, pageKey, runShapeCommand]);

  useLayoutEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target;
      if (
        (!canEdit && !drainingKeyboardEditsRef.current) ||
        (target instanceof HTMLElement &&
          (target.isContentEditable ||
            target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT"))
      ) {
        return;
      }
      const command = markClipboardCommand(e);
      const direction = zOrderDirectionForKey(e);
      if (!isImportedAnnotationEditKey(e.key) && !command && !direction) return;
      if (command === "paste") {
        const viewport = layerRef.current?.closest<HTMLElement>('[data-testid="viewer-viewport"]');
        const targetKey = viewport?.dataset.activePageKey || viewport?.querySelector<HTMLElement>("[data-page-key]:hover")?.dataset.pageKey || clipboard?.pageKey;
        if (targetKey !== pageKey) return;
      }
      if (command === "paste" && (e.defaultPrevented || shouldIgnoreViewerHotkeyTarget(document.activeElement) || isModalDialogOpen())) return;
      if (!primarySelectedAnnotationId && !dragRef.current && !(command === "paste" && canPasteHere)) return;
      if (!pageInView(layerRef.current)) return;
      // A pointer drag owns its frozen starting revision until pointer-up.
      if (dragRef.current) {
        e.preventDefault();
        return;
      }
      const selected = annotationsRef.current.find(
        (annotation) => annotation.id === primarySelectedAnnotationId && !annotation.hidden &&
          !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id),
      );
      // The mark layer copies a pick of several.
      if (command === "duplicate" && pickedTogether) return;
      if (command) {
        const pickedText = window.getSelection();
        if ((command === "cut" || command === "copy") && pickedText && !pickedText.isCollapsed) return;
        if (command === "paste" ? canPasteHere
          : selected) {
          e.preventDefault();
          e.stopImmediatePropagation();
          runShapeCommand(command, selected);
          return;
        }
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // With drawings or Nodes picked too, their Delete takes these along.
        if (pickedOn(walkId, "marks", pageKey).count > 0 || pickedOn(walkId, "nodes", pageKey).count > 0) return;
        e.preventDefault();
        moverRef.current?.remove?.(cryptoRandomUuid());
        return;
      }
      if (!selected || selected.style?.locked) return;
      if (direction && keyboardEditOwnershipKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        arrange(selected.id, direction);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const turn = (e.key === "[" ? -1 : 1) * (e.shiftKey ? 10 : 1);
      if (isImportedTextMarkup(selected.subtype)) return;
      e.preventDefault();
      keyboardEditQueueRef.current.push({
        annotationId: selected.id,
        apply: (annotation) =>
          clampImportedAnnotationToPage(
            { ...annotation, rotation: annotation.rotation + turn },
            pageWidth,
            pageHeight,
          ),
      });
      void drainKeyboardEdits();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canEdit,
    drainKeyboardEdits,
    interactive,
    pageHeight,
    pageWidth,
    pickedTogether,
    primarySelectedAnnotationId,
    arrange,
    runShapeCommand,
    canPasteHere, clipboard, pageKey,
    keyboardEditOwnershipKey,
    selectImportedAnnotations,
    unsupportedAppearanceIds,
    walkId,
  ]);

  useEffect(() => {
    if (!ownsActiveViewer || !activeViewer.walkthroughId) return;
    const walkthroughId = activeViewer.walkthroughId;
    return addWalkthroughEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      (e) => {
        const detail = e.detail;
        if (
          !isWalkthroughPdfAnnotationSelectionPayload(detail) ||
          detail.walkthroughId !== walkthroughId
        ) {
          return;
        }
        if (detail.pageKey && detail.pageKey !== pageKey) {
          if ((detail.selectionMode ?? "replace") === "replace") {
            setSelectionFromExternal([]);
          }
          return;
        }
        const ids = (detail.annotationIds ?? []).filter((id) =>
          annotationIdsOnPage.has(id) || annotationsRef.current.some(annotation => annotation.id === id && !annotation.hidden),
        );
        setSelectionFromExternal(
          mergeImportedAnnotationSelection(
            effectiveSelectedAnnotationIds,
            ids,
            detail.selectionMode ?? "replace",
          ),
        );
      },
    );
  }, [
    annotationIdsOnPage,
    activeViewer.walkthroughId,
    effectiveSelectedAnnotationIds,
    ownsActiveViewer,
    pageKey,
    setSelectionFromExternal,
  ]);

  // Keep a measurable paste target after cutting the last shape.
  if (!width || !height || (!visibleAnnotations.length && !canPasteHere)) return null;

  // The layer turns with its page, so screen moves map back through the turn.
  function localDelta(e: ReactPointerEvent<Element>, drag = dragRef.current) {
    const layer = layerRef.current;
    const rotation = viewRotationOf(layer);
    const rect = layer ? unturnedScreenSize(layer.getBoundingClientRect(), rotation) : null;
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    const move = screenDeltaToLocal(
      e.clientX - (drag?.startX ?? e.clientX),
      e.clientY - (drag?.startY ?? e.clientY),
      rotation,
    );
    return {
      dx: move.dx / scaleX / safeUserScale,
      dy: move.dy / scaleY / safeUserScale,
    };
  }

  function localPoint(e: { clientX: number; clientY: number }) {
    const layer = layerRef.current;
    if (!layer) return { x: e.clientX / safeUserScale, y: e.clientY / safeUserScale };
    const { u, v } = clientPointToLocalFraction(
      layer.getBoundingClientRect(),
      e.clientX,
      e.clientY,
      viewRotationOf(layer),
    );
    return { x: (u * width) / safeUserScale, y: (v * height) / safeUserScale };
  }

  function startDrag(
    e: ReactPointerEvent<Element>,
    annotation: PdfImportedAnnotation,
    mode: DragMode,
    reshape?: Reshape,
    preview = annotation,
  ) {
    if (!canEdit || annotation.style?.locked || unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPoint = localPoint(e);
    suppressNextLayerClickRef.current = false;
    const group = mode === "move" && effectiveSelectedAnnotationIds.has(annotation.id) ? holdGroup() : null;
    dragRef.current = {
      group,
      id: annotation.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startAngle: importedAnnotationAngleForPoint(startPoint, annotation),
      startAnnotation: annotation,
      saved: annotationsRef.current.find((candidate) => candidate.id === annotation.id) ?? annotation,
      previewAnnotation: preview,
      reshape,
    };
    if (preview !== annotation) replaceAnnotation(preview);
    if (!effectiveSelectedAnnotationIds.has(annotation.id)) {
      selectImportedAnnotations([annotation.id], { subtype: annotation.subtype });
    }
  }

  /** Where a dragged point lands: Survey's snaps, as when drawing. Page px. */
  function snapPoint(e: ReactPointerEvent<Element>, annotation: PdfImportedAnnotation, anchor: XY | null, at: XY, corner: number | null): XY {
    const perPt = annotation.metadata.viewportScale ?? 1;
    const layer = layerRef.current;
    const shown = layer ? unturnedScreenSize(layer.getBoundingClientRect(), viewRotationOf(layer)).width : 0;
    const part = ({ x, y }: XY) => ({ xPct: x / pageWidth, yPct: y / pageHeight });
    const { point, target } = snapDrawnPoint({
      anchor: anchor && part(anchor),
      point: part(at),
      event: e,
      page: { width: pageWidth / perPt, height: pageHeight / perPt },
      unitsPerScreenPx: shown > 0 ? pageWidth / perPt / shown : 1,
      marks: [
        ...markSnapPoints(readMarkups(walkId).annotationsByPage[pageKey] ?? []),
        ...annotationsRef.current.flatMap((other) => {
          if (other.hidden || (other.id === annotation.id && corner === null)) return [];
          const points = importedMarkPoints(other)?.points ?? [];
          return points.filter((_, index) => other.id !== annotation.id || index !== corner).map(part);
        }),
      ],
      plan: planSnapIndex(pageKey),
      enabled: readMarkSnapping(),
    });
    setPointSnap(target && { target, screenToLocal: shown > 0 ? width / shown : 1 });
    return { x: point.xPct * pageWidth, y: point.yPct * pageHeight };
  }

  /** The spot on a side of the one picked polyline or polygon under the pointer. */
  function sideAt(point: { clientX: number; clientY: number }) {
    const layer = layerRef.current;
    if (!polyShape || !lone || !layer) return null;
    const shown = unturnedScreenSize(layer.getBoundingClientRect(), viewRotationOf(layer)).width;
    const scale = suiteHandleScale(shown > 0 ? width / shown : 1, (lone.metadata.viewportScale ?? 1) * safeUserScale);
    return nearestPolySide(polyShape, localPoint(point), POLY_SIDE_REACH_PX * scale / safeUserScale);
  }

  function openSideMenu(point: { x: number; y: number; touch: boolean }) {
    const spot = sideAt({ clientX: point.x, clientY: point.y });
    if (!spot || !lone) return false;
    cancelDrag();
    vertexPick.setMenu({ annotationId: lone.id, spot, ...point });
    return true;
  }
  /** The dots of the one picked line, polyline or polygon. */
  function pointEditsFor(annotation: PdfImportedAnnotation, shape: NonNullable<typeof pointShape>): MarkPointEdits {
    const unitsPerPt = annotation.metadata.viewportScale ?? 1;
    const withPoints = (points: readonly XY[]) =>
      withImportedMarkPoints(annotation, originalPaintOf(annotation), points, pageWidth, pageHeight);
    const lineReshape = (press: ReactPointerEvent<Element>, handle: number): Reshape => {
      const from = localPoint(press);
      const start = shape.points[0]!, end = shape.points.at(-1)!;
      const line = { start, end, midpoint: shape.points.length === 3 ? shape.points[1]! : null };
      return (e) => {
        const at = localPoint(e);
        let delta = { x: at.x - from.x, y: at.y - from.y };
        if (handle !== 2) {
          const [moved, fixed] = handle === 0 ? [start, end] : [end, start];
          const landed = snapPoint(e, annotation, fixed, { x: moved.x + delta.x, y: moved.y + delta.y }, null);
          delta = { x: landed.x - moved.x, y: landed.y - moved.y };
        }
        const next = moveLineHandle(line, handle, delta, unitsPerPt);
        return withPoints(next.midpoint ? [next.start, next.midpoint, next.end] : [next.start, next.end]);
      };
    };
    const cornerReshape = (points: readonly XY[], index: number): Reshape => (e) => {
      // Shift locks the side from the previous corner.
      const previous = points[index - 1] ?? (shape.kind === "polygon" ? points.at(-1) : points[1]);
      const at = localPoint(e);
      const landed = snapPoint(e, annotation, previous ?? null, {
        x: Math.max(0, Math.min(pageWidth, at.x)),
        y: Math.max(0, Math.min(pageHeight, at.y)),
      }, index);
      return withPoints(points.map((point, i) => (i === index ? landed : point)));
    };
    return {
      shape,
      pick: vertexPick,
      unitsPerPt,
      onDrag: (event, index) =>
        startDrag(event, annotation, "point", shape.kind === "line" ? lineReshape(event, index) : cornerReshape(shape.points, index)),
      onAdd: (event, side) => {
        if (shape.kind === "line") return;
        const added = insertPolyPoint({ kind: shape.kind, points: shape.points }, side, 0.5);
        const preview = added && withPoints(added.points);
        if (preview) startDrag(event, annotation, "point", cornerReshape(added.points, side + 1), preview);
      },
      onLetGo: cancelDrag,
    };
  }

  /** Everything picked on this page, when that is more than the mark pressed. */
  function holdGroup() {
    const mover = moverRef.current;
    const box = mover?.begin() ?? null;
    if (!mover || !box) return null;
    const others = holdPick(walkId, ["marks", "nodes"], pageKey);
    if (!others && selectedAnnotations.length < 2) {
      mover.cancel();
      return null;
    }
    return { box: unionPickBox([box, others?.box])!, others: others?.mover ?? null };
  }

  function groupShift(e: ReactPointerEvent<Element>, box: PickBox, from = dragRef.current) {
    const { dx, dy } = localDelta(e, from);
    return clampPickMove(box, dx / pageWidth, dy / pageHeight);
  }

  function moveDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 3) return;
    setCapturedHandle(drag.mode);
    suppressNextLayerClickRef.current = true;
    if (drag.group) {
      const shift = groupShift(e, drag.group.box);
      moverRef.current?.preview(shift.dx, shift.dy);
      drag.group.others?.preview(shift.dx, shift.dy);
      return;
    }
    if (drag.reshape) {
      const next = drag.reshape(e);
      if (!next) return;
      drag.previewAnnotation = next;
      replaceAnnotation(next);
      return;
    }
    if (drag.mode === "rotate") {
      const point = localPoint(e);
      const next = rotatedImportedAnnotation(
        drag.startAnnotation,
        drag.startAngle,
        point,
        pageWidth,
        pageHeight,
        e.shiftKey,
        e.altKey,
      );
      drag.previewAnnotation = next;
      replaceAnnotation(next);
      return;
    }
    const { dx, dy } = localDelta(e);
    const mode = drag.mode;
    if (mode === "point") return;
    const next = (() => {
      if (mode === "move") {
        return movedImportedAnnotation(
          drag.startAnnotation,
          dx,
          dy,
          pageWidth,
          pageHeight,
        );
      }
      return resizedImportedAnnotation(
        mode,
        drag.startAnnotation,
        dx,
        dy,
        pageWidth,
        pageHeight,
      );
    })();
    drag.previewAnnotation = next;
    replaceAnnotation(next);
  }

  function stopDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    e.stopPropagation();
    dragRef.current = null;
    setCapturedHandle(null);
    setPointSnap(null);
    if (drag.group) {
      const { box, others } = drag.group;
      if (e.type === "pointercancel" || !suppressNextLayerClickRef.current) {
        moverRef.current?.cancel();
        others?.cancel();
      } else {
        const shift = groupShift(e, box, drag);
        groupDraggedRef.current = true;
        const groupId = cryptoRandomUuid();
        moverRef.current?.drop(shift.dx, shift.dy, groupId);
        others?.drop(shift.dx, shift.dy, groupId);
      }
    } else if (e.type === "pointercancel") {
      replaceAnnotation(drag.saved);
    } else if (
      // A press on "+" adds its point even when it does not move.
      drag.reshape
        ? drag.previewAnnotation !== drag.startAnnotation
        : Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3 &&
          importedAnnotationGeometryChanged(
            drag.startAnnotation,
            drag.previewAnnotation,
          )
    ) {
      void editActions.commitEdit({
        before: drag.saved,
        after: drag.previewAnnotation,
      });
    } else if (drag.previewAnnotation !== drag.startAnnotation) {
      replaceAnnotation(drag.saved);
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Pointer capture may already be gone if the browser canceled the drag.
    }
  }

  return (
    <div
      ref={layerRef}
      data-pdf-imported-annotation-layer
      data-imported-paste-page={canPasteHere ? pageKey : undefined}
      data-pdf-imported-annotation-save-status={editScope ? editActions.status : undefined}
      data-pdf-imported-annotation-count={visibleAnnotations.length}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        // No z-index and no containment here: the marks and the handles below
        // each take their own height among the page's layers.
        pointerEvents: "none",
        overflow: "visible",
      }}
      onPointerDownCapture={event => {
        pressedShapeRef.current = null;
        groupDraggedRef.current = false;
        if (!canEdit || !(event.target instanceof Element)) return;
        const id = event.target.closest("[data-pdf-imported-annotation-id]")?.getAttribute("data-pdf-imported-annotation-id");
        const hit = visibleAnnotations.find(annotation => annotation.id === id);
        if (!hit || unsupportedAppearanceIds.has(hit.copySourceId ?? hit.id)) return;
        pressedShapeRef.current = { id: hit.id, subtype: hit.subtype };
        shapeLongPress.onPointerDown(event);
      }}
      onClickCapture={event => {
        // The finger lifting after a hold that opened the menu is not a tap.
        if (shapeLongPress.consumeClick() || groupDraggedRef.current) {
          groupDraggedRef.current = false;
          suppressNextLayerClickRef.current = false;
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onContextMenuCapture={event => {
        if (!canEdit || !(event.target instanceof Element)) return;
        const id = event.target.closest("[data-pdf-imported-annotation-id]")?.getAttribute("data-pdf-imported-annotation-id");
        // The picked mark's grabbers and "+" give its menu, as on your own marks.
        const onHandle = event.target.closest("[data-add-vertex], [data-selection-handle], [data-box-move-grip], [data-pdf-imported-annotation-handle]");
        const hit = onHandle ? lone : visibleAnnotations.find(annotation => annotation.id === id);
        if (!hit || unsupportedAppearanceIds.has(hit.copySourceId ?? hit.id)) return;
        event.preventDefault();
        event.stopPropagation();
        if (isBrowserFingerPress(event.nativeEvent)) return;
        shapeLongPress.cancelForNativeMenu();
        const touch = longPressMayArm((event.nativeEvent as PointerEvent).pointerType);
        // A held finger on a side of the picked shape offers a point there; a mouse gets the mark's menu.
        if (touch && !onHandle && hit.id === lone?.id && openSideMenu({ x: event.clientX, y: event.clientY, touch })) return;
        // Under Pan a right click opens the mark's menu and leaves the pick alone (Survey).
        if (!panning || touch) selectImportedAnnotations([hit.id], {subtype: hit.subtype});
        setMenu({id: hit.id, x: event.clientX, y: event.clientY, touch});
      }}
      onClick={
        interactive && !panning
          ? (e) => {
              if (e.target instanceof Node && !e.currentTarget.contains(e.target)) return;
              if (suppressNextLayerClickRef.current) {
                suppressNextLayerClickRef.current = false;
                e.stopPropagation();
                return;
              }
              selectImportedAnnotations([]);
            }
          : undefined
      }
    >
      {/* Under what was drawn here (z-5 at rest, z-55 under a tool), as in
          Survey and in the exported PDF: a mark drawn over a filled box that
          came with the PDF shows and takes the press. */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: IMPORTED_MARKS_Z, contain: "layout style" }}>
      {visibleAnnotations.map((annotation) => (
        <PdfImportedAnnotationItem
          key={annotation.id}
          annotation={annotation}
          appearance={annotationAppearances.get(annotation.copySourceId ?? annotation.id)}
          selected={effectiveSelectedAnnotationIds.has(annotation.id)}
          interactive={
            interactive && !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)
          }
          paintedByPage={paintedByPageIds.has(annotation.id)}
          washed={pickedTogether && effectiveSelectedAnnotationIds.has(annotation.id)}
          panning={panning}
          canTransform={canEdit && (!panning || effectiveSelectedAnnotationIds.has(annotation.id)) && !annotation.style?.locked && !isImportedTextMarkup(annotation.subtype) && !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)}
          userScale={userScale}
          pageKey={pageKey}
          onSelect={(id, selectionMode = "replace") => {
            const nextAnnotation = id
              ? annotations.find((candidate) => candidate.id === id)
              : null;
            selectImportedAnnotations(id ? [id] : [], {
              subtype: nextAnnotation?.subtype ?? null,
              selectionMode,
            });
          }}
          onDoubleClick={(event) => {
            // On a side of the picked shape it adds a point. A finger holds the side instead (Survey).
            const touch = (event.nativeEvent as PointerEvent).pointerType === "touch";
            const spot = canEdit && !touch && annotation.id === lone?.id ? sideAt(event) : null;
            if (spot) vertexPick.addVertex(annotation.id, spot);
            else if (activeTool === "select" && canEdit && !pickedTogether && !annotation.style?.locked && importedMarkPoints(annotation)) {
              setBoxEdit(annotation.id);
            }
          }}
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ))}
      </div>
      {/* The picked mark's box and handles stay over everything drawn. */}
      <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 60 }}>
      {pointSnap && lone ? (
        <svg aria-hidden="true" width={width} height={height} style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none", zIndex: 3 }}>
          <DrawSnapMark target={pointSnap.target} screenToLocal={pointSnap.screenToLocal}
            unitToLocal={(lone.metadata.viewportScale ?? 1) * safeUserScale} />
        </svg>
      ) : null}
      {interactive && !isReadonly && editScope && !pickedTogether
        ? selectedAnnotations.map((selectedAnnotation) => (
            unsupportedAppearanceIds.has(selectedAnnotation.copySourceId ?? selectedAnnotation.id) ? null :
            <PdfImportedAnnotationSelectionBox
              key={selectedAnnotation.id}
              selectedAnnotation={boxFrame ?? selectedAnnotation}
              fixed={isImportedTextMarkup(selectedAnnotation.subtype)}
              selectedBox={scaledImportedAnnotationBox(
                boxFrame ?? selectedAnnotation,
                userScale,
              )}
              mark={importedQuickBarMark(selectedAnnotation,annotationAppearances.get(selectedAnnotation.copySourceId ?? selectedAnnotation.id)?.originalPaint)}
              onStyle={(patch, meta) => restyle(selectedAnnotation, patch, meta)}
              pointEdits={pointShape ? pointEditsFor(selectedAnnotation, pointShape) : undefined}
              userScale={safeUserScale}
              onProperties={isWebFeatureOn("properties-panel") ? () => setPropertiesPanelOpen(true) : undefined}
              onMore={selectedAnnotations.length === 1
                ? point => setMenu({...point, id: selectedAnnotation.id}) : undefined}
              onComment={canEdit && selectedAnnotations.length === 1
                ? () => requestImportedShapeComments(editScope, selectedAnnotation) : undefined}
              onDuplicate={selectedAnnotations.length === 1
                ? () => runShapeCommand("duplicate", selectedAnnotation) : undefined}
              capturedHandle={capturedHandle ?? undefined}
              movable={canEdit && boxTurns}
              showQuickBar={!capturedHandle}
              pickCount={1 + nodesPickedHere}
              onDelete={!selectedAnnotation.style?.locked && selectedAnnotations.length === 1 ? () => {
                if (nodesPickedHere > 0) {
                  dispatchWalkthroughEvent("walkthrough.pick.delete.requested", { walkthroughId: walkId });
                  return;
                }
                selectImportedAnnotations([]);
                keyboardEditQueueRef.current.push({
                  annotationId: selectedAnnotation.id,
                  apply: (annotation) => ({ ...annotation, hidden: true }),
                });
                void drainKeyboardEdits();
              } : undefined}
              onAngle={rotation => {
                if(!canEdit || selectedAnnotation.style?.locked) return;
                const from = boxFrame ?? selectedAnnotation;
                const after = clampImportedAnnotationToPage({...from,rotation},pageWidth,pageHeight);
                if (!importedAnnotationGeometryChanged(from,after)) return;
                replaceAnnotation(after);
                void editActions.commitEdit({before:selectedAnnotation,after});
              }}
              startDrag={startDrag}
              moveDrag={moveDrag}
              stopDrag={stopDrag}
            />
          ))
        : null}
      {canEdit && gripMarks[0] && !boxTurns && !groupTurns ? (
        <PdfImportedAnnotationMoveGrip
          lead={gripMarks[0]}
          frames={gripMarks.map(huggedFrame)}
          userScale={userScale}
          hidden={capturedHandle !== null}
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ) : null}
      </div>
      {canEdit && menu && menuAnnotation && <ImportedShapeMenu {...menu} locked={Boolean(menuAnnotation.style?.locked)}
        selectionTarget={() => effectiveSelectedAnnotationIds.has(menuAnnotation.id)
          ? layerRef.current?.querySelector("[data-pdf-imported-annotation-selection-box]") ?? null : null}
        canPaste={canPasteHere}
        stack={orderedAnnotations} index={visibleAnnotations.indexOf(menuAnnotation)}
        onCommand={command => runShapeCommand(command, menuAnnotation)}
        onComment={editScope
          ? () => requestImportedShapeComments(editScope, menuAnnotation) : undefined}
        onProperties={phone && isWebFeatureOn("properties-panel") ? () => {
          if (!effectiveSelectedAnnotationIds.has(menuAnnotation.id)) selectImportedAnnotations([menuAnnotation.id], { subtype: menuAnnotation.subtype });
          setPropertiesPanelOpen(true);
        } : undefined}
        onArrange={direction => arrange(menuAnnotation.id, direction)} onClose={() => setMenu(null)} />}
      {/* Survey's one toast at the bottom centre, a row of the viewer's toast
          stack on the body, so the zoomed page's transform does not carry it
          and it never covers another toast. It fades out instead of cutting.
          A save that works says nothing, as in Survey. */}
      <StackedToast show={Boolean(editScope) && editActions.status === "error"}>
        <div role="status" className={TOAST_ERROR}>
          <span className="min-w-0">{editActions.message}</span>
          {editActions.canRetry ? (
            <button type="button" onClick={() => void editActions.retry()} className={TOAST_ACTION}>
              Try again
            </button>
          ) : null}
        </div>
      </StackedToast>
    </div>
  );
}
