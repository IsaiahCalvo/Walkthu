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
import { useSelectionMode } from "./selection/selection-mode";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import type { PdfImportedAnnotationAppearance } from "./pdf-imported-annotation-rendering";
import { copyOrigin, samePdf } from "@/lib/imported-copy-origin";
import { importedQuickBarMark, patchImportedPaint, resolveImportedPaint } from "./selection/imported-mark-paint";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import { importedPdfAnnotationEditScopeKey, useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";
import {
  PdfImportedAnnotationItem,
  PdfImportedAnnotationSelectionBox,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  clampImportedAnnotationToPage,
  importedAnnotationGeometryChanged,
  importedAnnotationAngleForPoint,
  movedImportedAnnotation,
  resizedImportedAnnotation,
  rotatedImportedAnnotation,
  scaledImportedAnnotationBox,
  type ImportedAnnotationDragMode,
} from "./pdf-imported-annotation-overlay-model";
import { isModalDialogOpen, shouldIgnoreViewerHotkeyTarget } from "./viewer-hotkeys";
import { useViewerActiveState } from "./viewer-active-state";
import { useIsReadonly } from "./viewer-mode";
import { useImportedAnnotationEditActions } from "./use-imported-annotation-edit-actions";

import { sortedImportedMarks, movedImportedOrder, zOrderDirectionForKey, type ImportedShapeMove } from "@/lib/imported-shape-order";
import { MARK_COPY_STEP_PT, markClipboardCommand, pasteRepeatPt, copyImportedMark, readCopiedImportedMark, subscribeCopiedMarks } from "./stroke-layer/mark-clipboard";
import { ImportedShapeMenu, type ImportedShapeCommand } from "./selection/imported-shape-menu";
import { ImportedShapeColourSheet } from "./selection/imported-shape-colour-sheet";
import type { QuickBarStylePatch } from "./selection/selection-quick-bar";
import type { ColourChangeMeta } from "./markup-style-controls";
import type { ImportedLineStyle } from "@/lib/imported-shape-line-style";
import { usePhoneLayout } from "@/lib/phone-layout";
import { longPressMayArm, useTouchLongPress, type LongPress } from "./touch-long-press";
import { requestImportedShapeComments } from "./comments/comments-store";
import { TOAST, TOAST_ACTION, TOAST_ERROR } from "../toast-look";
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
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "ArrowUp" ||
    key === "ArrowDown" ||
    key === "[" ||
    key === "]"
  );
}

export function PdfImportedAnnotationOverlay({
  sourcePageIndex,
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  annotationAppearances = new Map(),
  unsupportedAppearanceIds = new Set(),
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
    mode: ImportedAnnotationDragMode;
    pointerId: number;
    startX: number;
    startY: number;
    startAngle: number;
    startAnnotation: PdfImportedAnnotation;
    previewAnnotation: PdfImportedAnnotation;
  } | null>(null);
  const suppressNextLayerClickRef = useRef(false);
  const [capturedHandle, setCapturedHandle] = useState<ImportedAnnotationDragMode | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number; touch: boolean } | null>(null);
  // A phone recolours from the shape's menu (the quick bar there has no discs).
  const phone = usePhoneLayout();
  const [colourFor, setColourFor] = useState<string | null>(null);
  const clipboard = useSyncExternalStore(subscribeCopiedMarks, readCopiedImportedMark, () => null);
  const annotationsRef = useRef(annotations);
  useLayoutEffect(() => {
    annotationsRef.current = annotations;
  }, [annotations]);

  const interactive = ownsActiveViewer && activeTool === "select";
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
  const keyboardEditQueueRef = useRef<
    Array<{
      annotationId: string;
      apply: (annotation: PdfImportedAnnotation) => PdfImportedAnnotation;
    } | { create: PdfImportedAnnotation; onCreate: () => void }>
  >([]);
  const keyboardEditGenerationRef = useRef(0);
  const drainingKeyboardEditsRef = useRef(false);
  const drainKeyboardEdits = useCallback(async () => {
    if (drainingKeyboardEditsRef.current) return;
    const generation = keyboardEditGenerationRef.current;
    drainingKeyboardEditsRef.current = true;
    try {
      while (keyboardEditQueueRef.current.length > 0) {
        if (keyboardEditGenerationRef.current !== generation) break;
        const queued = keyboardEditQueueRef.current.shift()!;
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
          keyboardEditQueueRef.current = [];
          break;
        }
      }
    } finally {
      drainingKeyboardEditsRef.current = false;
    }
  }, [replaceAnnotation, unsupportedAppearanceIds]);

  // One paint change for the quick bar and the phone colour sheet.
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
      keyboardEditQueueRef.current = [];
    },
    [keyboardEditOwnershipKey],
  );

  useEffect(() => {
    if (canEdit) return;
    const drag = dragRef.current;
    if (drag) {
      replaceAnnotation(drag.startAnnotation);
      setCapturedHandle(null);
    }
    dragRef.current = null;
    suppressNextLayerClickRef.current = false;
  }, [canEdit, replaceAnnotation]);
  const effectiveSelectedAnnotationIds = useMemo(
    () =>
      selectedAnnotationIds ??
      new Set(selectedAnnotationId ? [selectedAnnotationId] : []),
    [selectedAnnotationId, selectedAnnotationIds],
  );
  const orderedAnnotations = useMemo(
    () => sortedImportedMarks(annotations),
    [annotations],
  );
  const visibleAnnotations = useMemo(() => orderedAnnotations.map(entry => entry.annotation), [orderedAnnotations]);
  const menuAnnotation = visibleAnnotations.find(annotation => annotation.id === menu?.id);
  const colourAnnotation = visibleAnnotations.find(annotation => annotation.id === colourFor);
  const annotationIdsOnPage = useMemo(
    () => new Set(visibleAnnotations.map((annotation) => annotation.id)),
    [visibleAnnotations],
  );
  const selectedAnnotations = visibleAnnotations.filter((annotation) =>
    effectiveSelectedAnnotationIds.has(annotation.id),
  );
  const { showImportedShape } = useSelectionMode();
  const pickedSubtype = interactive && !isReadonly && selectedAnnotations.length === 1
    ? selectedAnnotations[0]?.subtype.toLowerCase()
    : null;
  const pickedShape = pickedSubtype === "square" ? "shape-rect" : pickedSubtype === "circle" ? "shape-ellipse" : null;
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
  // PDF's own rectangle or ellipse opens the same menu the right click does
  // (Survey's long press, touch-long-press.ts).
  const pressedShapeRef = useRef<{ id: string; subtype: string } | null>(null);
  const shapeLongPress = useTouchLongPress(
    useCallback(
      (press: LongPress) => {
        const pressed = pressedShapeRef.current;
        if (!pressed) return;
        selectImportedAnnotations([pressed.id], { subtype: pressed.subtype });
        setMenu({ id: pressed.id, x: press.x, y: press.y, touch: true });
      },
      [selectImportedAnnotations],
    ),
  );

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
    if (!source || !/^(square|circle)$/i.test(source.subtype)) return;
    const copy = (annotation: PdfImportedAnnotation) => copyImportedMark({
      scope: keyboardEditOwnershipKey, walkthroughId: editScope.walkthroughId, pageKey, annotation,
      ...(annotation.copyOrigin || (sourcePageIndex ?? editScope.pageIndex) <= 9999 ? { origin: copyOrigin({ ...editScope, pageIndex: sourcePageIndex ?? editScope.pageIndex }, annotation) } : {}),
      paint: resolveImportedPaint(annotation, annotationAppearances.get(annotation.copySourceId ?? annotation.id)?.originalPaint),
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
      if (e.key === "Escape") {
        selectImportedAnnotations([]);
        return;
      }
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
      if (command) {
        const pickedText = window.getSelection();
        if ((command === "cut" || command === "copy") && pickedText && !pickedText.isCollapsed) return;
        if (command === "paste" ? canPasteHere
          : selected && /^(square|circle)$/i.test(selected.subtype)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          runShapeCommand(command, selected);
          return;
        }
      }
      if (!selected || selected.style?.locked) return;
      if (direction && keyboardEditOwnershipKey && /^(square|circle)$/i.test(selected.subtype)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        arrange(selected.id, direction);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const step = e.shiftKey ? 10 : 1;
      let apply:
        | ((annotation: PdfImportedAnnotation) => PdfImportedAnnotation)
        | null = null;
      if (e.key === "Delete" || e.key === "Backspace") {
        apply = (annotation) => ({ ...annotation, hidden: true });
      } else if (e.key === "ArrowLeft") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, -step, 0, pageWidth, pageHeight);
      } else if (e.key === "ArrowRight") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, step, 0, pageWidth, pageHeight);
      } else if (e.key === "ArrowUp") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, 0, -step, pageWidth, pageHeight);
      } else if (e.key === "ArrowDown") {
        apply = (annotation) =>
          movedImportedAnnotation(annotation, 0, step, pageWidth, pageHeight);
      } else if (e.key === "[" || e.key === "]") {
        const direction = e.key === "[" ? -step : step;
        apply = (annotation) =>
          clampImportedAnnotationToPage(
            { ...annotation, rotation: annotation.rotation + direction },
            pageWidth,
            pageHeight,
          );
      }
      if (!apply) return;
      e.preventDefault();
      keyboardEditQueueRef.current.push({
        annotationId: selected.id,
        apply,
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
    primarySelectedAnnotationId,
    arrange,
    runShapeCommand,
    canPasteHere, clipboard, pageKey,
    keyboardEditOwnershipKey,
    selectImportedAnnotations,
    unsupportedAppearanceIds,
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
  function localDelta(e: ReactPointerEvent<Element>) {
    const layer = layerRef.current;
    const rotation = viewRotationOf(layer);
    const rect = layer ? unturnedScreenSize(layer.getBoundingClientRect(), rotation) : null;
    const scaleX = rect && width > 0 ? rect.width / width : 1;
    const scaleY = rect && height > 0 ? rect.height / height : 1;
    const drag = dragRef.current;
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

  function localPoint(e: ReactPointerEvent<Element>) {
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
    mode: ImportedAnnotationDragMode,
  ) {
    if (!canEdit || annotation.style?.locked || unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const startPoint = localPoint(e);
    dragRef.current = {
      id: annotation.id,
      mode,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startAngle: importedAnnotationAngleForPoint(startPoint, annotation),
      startAnnotation: annotation,
      previewAnnotation: annotation,
    };
    if (!effectiveSelectedAnnotationIds.has(annotation.id)) {
      selectImportedAnnotations([annotation.id], { subtype: annotation.subtype });
    }
  }

  function moveDrag(e: ReactPointerEvent<Element>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= 3) return;
    setCapturedHandle(drag.mode);
    suppressNextLayerClickRef.current = true;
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
    if (e.type === "pointercancel") {
      replaceAnnotation(drag.startAnnotation);
    } else if (
      Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3 &&
      importedAnnotationGeometryChanged(
        drag.startAnnotation,
        drag.previewAnnotation,
      )
    ) {
      void editActions.commitEdit({
        before: drag.startAnnotation,
        after: drag.previewAnnotation,
      });
    } else if (drag.previewAnnotation !== drag.startAnnotation) {
      replaceAnnotation(drag.startAnnotation);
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
      data-pdf-imported-annotation-count={visibleAnnotations.length}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width,
        height,
        pointerEvents: "none",
        zIndex: 60,
        overflow: "visible",
        contain: "layout style",
      }}
      onPointerDownCapture={event => {
        pressedShapeRef.current = null;
        if (!canEdit || !(event.target instanceof Element)) return;
        const id = event.target.closest("[data-pdf-imported-annotation-id]")?.getAttribute("data-pdf-imported-annotation-id");
        const hit = visibleAnnotations.find(annotation => annotation.id === id);
        if (!hit || !/^(square|circle)$/i.test(hit.subtype) || unsupportedAppearanceIds.has(hit.copySourceId ?? hit.id)) return;
        pressedShapeRef.current = { id: hit.id, subtype: hit.subtype };
        shapeLongPress.onPointerDown(event);
      }}
      onClickCapture={event => {
        // The finger lifting after a hold that opened the menu is not a tap.
        if (shapeLongPress.consumeClick()) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onContextMenuCapture={event => {
        if (!canEdit || !(event.target instanceof Element)) return;
        const id = event.target.closest("[data-pdf-imported-annotation-id]")?.getAttribute("data-pdf-imported-annotation-id");
        const hit = visibleAnnotations.find(annotation => annotation.id === id);
        if (!hit || !/^(square|circle)$/i.test(hit.subtype) || unsupportedAppearanceIds.has(hit.copySourceId ?? hit.id)) return;
        // The browser's own long-press menu (Android) wins over ours.
        shapeLongPress.cancelForNativeMenu();
        event.preventDefault();
        event.stopPropagation();
        selectImportedAnnotations([hit.id], {subtype: hit.subtype});
        setMenu({id: hit.id, x: event.clientX, y: event.clientY, touch: longPressMayArm((event.nativeEvent as PointerEvent).pointerType)});
      }}
      onClick={
        interactive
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
      {visibleAnnotations.map((annotation) => (
        <PdfImportedAnnotationItem
          key={annotation.id}
          annotation={annotation}
          appearance={annotationAppearances.get(annotation.copySourceId ?? annotation.id)}
          selected={effectiveSelectedAnnotationIds.has(annotation.id)}
          interactive={
            interactive && !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)
          }
          canTransform={canEdit && !annotation.style?.locked && !unsupportedAppearanceIds.has(annotation.copySourceId ?? annotation.id)}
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
          startDrag={startDrag}
          moveDrag={moveDrag}
          stopDrag={stopDrag}
        />
      ))}
      {interactive && !isReadonly && editScope
        ? selectedAnnotations.map((selectedAnnotation) => (
            unsupportedAppearanceIds.has(selectedAnnotation.copySourceId ?? selectedAnnotation.id) ? null :
            <PdfImportedAnnotationSelectionBox
              key={selectedAnnotation.id}
              selectedAnnotation={selectedAnnotation}
              selectedBox={scaledImportedAnnotationBox(
                selectedAnnotation,
                userScale,
              )}
              mark={importedQuickBarMark(selectedAnnotation,annotationAppearances.get(selectedAnnotation.copySourceId ?? selectedAnnotation.id)?.originalPaint)}
              onStyle={(patch, meta) => restyle(selectedAnnotation, patch, meta)}
              onMore={selectedAnnotations.length === 1 && /^(square|circle)$/i.test(selectedAnnotation.subtype)
                ? point => setMenu({...point, id: selectedAnnotation.id}) : undefined}
              onComment={canEdit && selectedAnnotations.length === 1 && /^(square|circle)$/i.test(selectedAnnotation.subtype)
                ? () => requestImportedShapeComments(editScope, selectedAnnotation) : undefined}
              onDuplicate={selectedAnnotations.length === 1 && /^(square|circle)$/i.test(selectedAnnotation.subtype)
                ? () => runShapeCommand("duplicate", selectedAnnotation) : undefined}
              capturedHandle={capturedHandle ?? undefined}
              showQuickBar={!capturedHandle}
              onDelete={!selectedAnnotation.style?.locked && selectedAnnotations.length === 1 ? () => {
                selectImportedAnnotations([]);
                keyboardEditQueueRef.current.push({
                  annotationId: selectedAnnotation.id,
                  apply: (annotation) => ({ ...annotation, hidden: true }),
                });
                void drainKeyboardEdits();
              } : undefined}
              onAngle={rotation => {
                if(!canEdit || selectedAnnotation.style?.locked) return;
                const after = clampImportedAnnotationToPage({...selectedAnnotation,rotation},pageWidth,pageHeight);
                if (!importedAnnotationGeometryChanged(selectedAnnotation,after)) return;
                replaceAnnotation(after);
                void editActions.commitEdit({before:selectedAnnotation,after});
              }}
              startDrag={startDrag}
              moveDrag={moveDrag}
              stopDrag={stopDrag}
            />
          ))
        : null}
      {canEdit && menu && menuAnnotation && <ImportedShapeMenu {...menu} locked={Boolean(menuAnnotation.style?.locked)}
        selectionTarget={() => layerRef.current?.querySelector("[data-pdf-imported-annotation-selection-box]") ?? null}
        canPaste={canPasteHere}
        stack={orderedAnnotations} index={visibleAnnotations.indexOf(menuAnnotation)}
        onCommand={command => runShapeCommand(command, menuAnnotation)}
        onColour={phone && /^(square|circle)$/i.test(menuAnnotation.subtype) ? () => setColourFor(menuAnnotation.id) : undefined}
        onComment={editScope && /^(square|circle)$/i.test(menuAnnotation.subtype)
          ? () => requestImportedShapeComments(editScope, menuAnnotation) : undefined}
        onArrange={direction => arrange(menuAnnotation.id, direction)} onClose={() => setMenu(null)} />}
      {canEdit && phone ? (
        <ImportedShapeColourSheet
          open={Boolean(colourAnnotation) && !colourAnnotation?.style?.locked}
          mark={colourAnnotation
            ? importedQuickBarMark(colourAnnotation, annotationAppearances.get(colourAnnotation.copySourceId ?? colourAnnotation.id)?.originalPaint)
            : null}
          onStyle={(patch, meta) => { if (colourAnnotation) restyle(colourAnnotation, patch, meta); }}
          onClose={() => setColourFor(null)}
        />
      ) : null}
      {/* Survey's one toast at the bottom centre, a row of the viewer's toast
          stack on the body, so the zoomed page's transform does not carry it
          and it never covers another toast. It fades out instead of cutting. */}
      <StackedToast show={Boolean(editScope) && editActions.status !== "idle"}>
        <div
          role="status"
          data-pdf-imported-annotation-save-status={editActions.status}
          className={editActions.status === "error" ? TOAST_ERROR : TOAST}
        >
          <span className="min-w-0">
            {editActions.status === "saving"
              ? "Saving imported PDF edit…"
              : editActions.status === "saved"
                ? "Imported PDF edit saved"
                : editActions.message}
          </span>
          {editActions.canRetry ? (
            <button type="button" onClick={() => void editActions.retry()} className={TOAST_ACTION}>
              Retry
            </button>
          ) : null}
        </div>
      </StackedToast>
    </div>
  );
}
