"use client";

// Imported-PDF-annotation overlay: selection, live transforms, and edit
// persistence for annotations baked into an uploaded PDF.
//
// Interaction reuses the shared stroke selection system (SelectionOverlay +
// useSelectionTransform + RotationInputField) so imported annotations and
// drawn strokes present one look and one set of gestures. Geometry, however,
// is a box + rotation (not per-point percent paths), so commits convert the
// live transform into a persisted `imported-edit` payload per annotation.
//
// Raster-ghosting rule: while an annotation is selected/transforming or has
// any stored edit, its baked raster copy is covered by a white mask at its
// ORIGINAL bounds and the geometry re-renders as live SVG at its current
// bounds — the stale pixels can never show through a moved annotation.
// Masks and repaints live in a separate paint layer BETWEEN the detail tiles
// (z-3) and the stroke layer (z-5): they occlude only baked raster pixels,
// never user strokes (z-5), search highlights (z-9), or pins (z-50).
// Subtypes whose repaint would be a generic-rectangle approximation (Stamp,
// Squiggly, contentless FreeText, …) cannot be transformed at all — masking
// their raster would permanently destroy their appearance; they stay
// selectable and hideable (a mask at the original bounds is exact for hide).

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import type { ToolId } from "./viewer-toolbar";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";
import {
  currentImportedAnnotationEdit,
  importedAnnotationEditForGeometry,
  isImportedAnnotationEdited,
  liveTransformToPageSpace,
  transformedImportedAnnotationGeometry,
} from "./pdf-imported-annotation-edits";
import {
  ImportedAnnotationLivePaint,
  ImportedAnnotationMaskRect,
  PdfImportedAnnotationItem,
  selectionModeForModifiers,
  type PdfImportedAnnotationSelectionMode,
} from "./pdf-imported-annotation-overlay-components";
import {
  canRepaintImportedAnnotation,
  scaledImportedAnnotationBox,
} from "./pdf-imported-annotation-overlay-model";
import { RotationInputField } from "./selection/rotation-input-field";
import { unionBBox } from "./selection/selection-bbox";
import { SelectionOverlay } from "./selection/selection-overlay";
import {
  normalizeDegrees,
  svgTransformAttribute,
  transformedBBox,
  type BBox,
  type LiveTransform,
  type ResizeHandleId,
} from "./selection/selection-transform-math";
import {
  useSelectionTransform,
  type TransformCommit,
} from "./selection/use-selection-transform";
import type { ImportedAnnotationEditUpdate } from "./use-imported-annotation-edit-actions";
import { useIsReadonly } from "./viewer-mode";

const HOVER_INTENT_MS = 150;
const HOVER_GRACE_MS = 500;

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

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.isContentEditable
  );
}

function canRepaintFaithfully(annotation: PdfImportedAnnotation): boolean {
  const paths = annotation.geometryPaths ?? annotation.inkPaths;
  return Boolean(paths?.length);
}

export function PdfImportedAnnotationOverlay({
  width,
  height,
  userScale,
  pageKey,
  activeTool,
  annotations,
  selectedAnnotationId,
  selectedAnnotationIds,
  onSelect,
  onSelectionChange,
  onCommitEdits,
}: {
  width: number;
  height: number;
  userScale: number;
  pageKey: string;
  activeTool: ToolId;
  annotations: PdfImportedAnnotation[];
  selectedAnnotationId?: string | null;
  selectedAnnotationIds?: ReadonlySet<string>;
  onSelect?: (id: string | null) => void;
  onSelectionChange?: (ids: string[]) => void;
  /** Persists committed geometry/hide edits; absent = selection-only. */
  onCommitEdits?: (updates: ImportedAnnotationEditUpdate[]) => void;
}) {
  const readonly = useIsReadonly();
  const layerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hostEl, setHostEl] = useState<HTMLElement | null>(null);
  const suppressLayerClickRef = useRef(false);
  const suppressItemClickRef = useRef(false);
  const [sessionAngle, setSessionAngle] = useState(0);
  const [inverseScale, setInverseScale] = useState(1);
  const [pillVisible, setPillVisible] = useState(false);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const interactive = activeTool === "select";
  const canEdit = interactive && !readonly && Boolean(onCommitEdits);
  const safeScale = userScale > 0 && Number.isFinite(userScale) ? userScale : 1;
  const pageW = width / safeScale;
  const pageH = height / safeScale;

  const effectiveSelectedAnnotationIds = useMemo(
    () =>
      selectedAnnotationIds ??
      new Set(selectedAnnotationId ? [selectedAnnotationId] : []),
    [selectedAnnotationId, selectedAnnotationIds],
  );
  const visibleAnnotations = useMemo(
    () => annotations.filter((annotation) => !annotation.hidden),
    [annotations],
  );
  const annotationIdsOnPage = useMemo(
    () => new Set(visibleAnnotations.map((annotation) => annotation.id)),
    [visibleAnnotations],
  );
  const selectedAnnotations = useMemo(
    () =>
      visibleAnnotations.filter((annotation) =>
        effectiveSelectedAnnotationIds.has(annotation.id),
      ),
    [effectiveSelectedAnnotationIds, visibleAnnotations],
  );
  const selectionBBox = useMemo(
    () =>
      unionBBox(
        selectedAnnotations.map(
          (annotation) =>
            scaledImportedAnnotationBox(annotation, safeScale) as BBox,
        ),
      ),
    [safeScale, selectedAnnotations],
  );
  // A group transform is all-or-nothing: one non-repaintable member (Stamp,
  // Squiggly, …) blocks move/resize/rotate for the whole selection.
  const selectionTransformable = useMemo(
    () =>
      selectedAnnotations.length > 0 &&
      selectedAnnotations.every(canRepaintImportedAnnotation),
    [selectedAnnotations],
  );

  // Reset the rotation-pill baseline when membership changes: a single
  // selection carries its own absolute rotation, groups start from 0.
  // Adjust-during-render so the reset lands with the selection change.
  const membershipKey = useMemo(
    () =>
      selectedAnnotations
        .map((annotation) => annotation.id)
        .sort()
        .join("|"),
    [selectedAnnotations],
  );
  const [prevMembershipKey, setPrevMembershipKey] = useState(membershipKey);
  if (prevMembershipKey !== membershipKey) {
    setPrevMembershipKey(membershipKey);
    setSessionAngle(
      selectedAnnotations.length === 1
        ? normalizeDegrees(selectedAnnotations[0]!.rotation)
        : 0,
    );
    setPillVisible(false);
  }

  const setSelectionFromExternal = useCallback(
    (ids: string[]) => {
      if (onSelectionChange) {
        onSelectionChange(ids);
        return;
      }
      onSelect?.(ids[0] ?? null);
    },
    [onSelect, onSelectionChange],
  );

  const selectImportedAnnotations = useCallback(
    (
      ids: string[],
      detail: {
        subtype?: string | null;
        selectionMode?: PdfImportedAnnotationSelectionMode;
      } = {},
    ) => {
      const { selectionMode = "replace", ...rest } = detail;
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        annotationIds: ids,
        pageKey,
        ...rest,
        ...(selectionMode === "replace" ? {} : { selectionMode }),
      });
    },
    [pageKey],
  );

  const buildEditUpdates = useCallback(
    (
      memberIds: string[],
      transform: LiveTransform,
      hidden = false,
    ): ImportedAnnotationEditUpdate[] => {
      const naturalTransform = liveTransformToPageSpace(transform, safeScale);
      const byId = new Map(
        visibleAnnotations.map((annotation) => [annotation.id, annotation]),
      );
      const updates: ImportedAnnotationEditUpdate[] = [];
      for (const id of memberIds) {
        const annotation = byId.get(id);
        if (!annotation) continue;
        const previous = currentImportedAnnotationEdit(annotation, pageW, pageH);
        const { box, rotationDeg } = transformedImportedAnnotationGeometry(
          annotation,
          naturalTransform,
        );
        updates.push({
          previous,
          edit: importedAnnotationEditForGeometry({
            sourceId: annotation.id,
            box,
            rotationDeg,
            hidden,
            pageW,
            pageH,
          }),
        });
      }
      return updates;
    },
    [pageH, pageW, safeScale, visibleAnnotations],
  );

  const handleCommit = useCallback(
    (commit: TransformCommit) => {
      suppressLayerClickRef.current = true;
      suppressItemClickRef.current = true;
      if (!canEdit) return;
      const updates = buildEditUpdates(commit.memberIds, commit.transform);
      if (updates.length > 0) onCommitEdits?.(updates);
      if (commit.mode === "rotate" && commit.finalAngleDeg !== null) {
        setSessionAngle(normalizeDegrees(commit.finalAngleDeg));
      }
    },
    [buildEditUpdates, canEdit, onCommitEdits],
  );

  const { session, beginMove, beginResize, beginRotate } =
    useSelectionTransform({
      svgRef,
      pageW: width,
      pageH: height,
      onCommit: handleCommit,
    });

  // Portal host for the rotation pill = the page shell (pointer events auto),
  // not this pointer-events:none layer.
  useEffect(() => {
    setHostEl(layerRef.current?.parentElement ?? null);
  }, [interactive]);

  // Zoom-invariant handle sizing, same rAF sampling as the stroke layer:
  // clientWidth is layout px, the bounding rect includes the live zoom-layer
  // CSS transform, so the ratio is page px per screen px.
  const hasSelection = selectedAnnotations.length > 0;
  useEffect(() => {
    if (!interactive || !hasSelection) return;
    let rafId: number | null = null;
    const sample = () => {
      const svg = svgRef.current;
      if (svg) {
        const rect = svg.getBoundingClientRect();
        if (rect.width > 0 && svg.clientWidth > 0) {
          const next = svg.clientWidth / rect.width;
          setInverseScale((prev) =>
            Math.abs(prev - next) / next > 0.005 ? next : prev,
          );
        }
      }
      rafId = requestAnimationFrame(sample);
    };
    rafId = requestAnimationFrame(sample);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [interactive, hasSelection]);

  useEffect(() => {
    if (!interactive) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      selectImportedAnnotations([]);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [interactive, selectImportedAnnotations]);

  // Delete/Backspace = persisted tombstone edit (hide + mask). The row stays
  // in the annotations table, so a later undo lane can flip `hidden` back.
  const onCommitEditsRef = useRef(onCommitEdits);
  useEffect(() => {
    onCommitEditsRef.current = onCommitEdits;
  }, [onCommitEdits]);
  useEffect(() => {
    if (!canEdit || selectedAnnotations.length === 0) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      if (isEditableEventTarget(e.target)) return;
      e.preventDefault();
      const updates: ImportedAnnotationEditUpdate[] = selectedAnnotations.map(
        (annotation) => {
          const previous = currentImportedAnnotationEdit(
            annotation,
            pageW,
            pageH,
          );
          return { previous, edit: { ...previous, hidden: true } };
        },
      );
      onCommitEditsRef.current?.(updates);
      selectImportedAnnotations([]);
      console.log("[pdf:annotations:hidden]", {
        pageKey,
        count: updates.length,
      });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canEdit, pageH, pageKey, pageW, selectImportedAnnotations, selectedAnnotations]);

  useEffect(() => {
    return addWalkthroughEventListener(
      "walkthrough.pdfAnnotations.selection.changed",
      (e) => {
        const detail = e.detail;
        if (detail?.pageKey && detail.pageKey !== pageKey) {
          if ((detail.selectionMode ?? "replace") === "replace") {
            setSelectionFromExternal([]);
          }
          return;
        }
        const ids = (detail?.annotationIds ?? []).filter((id) =>
          annotationIdsOnPage.has(id),
        );
        setSelectionFromExternal(
          mergeImportedAnnotationSelection(
            effectiveSelectedAnnotationIds,
            ids,
            detail?.selectionMode ?? "replace",
          ),
        );
      },
    );
  }, [
    annotationIdsOnPage,
    effectiveSelectedAnnotationIds,
    pageKey,
    setSelectionFromExternal,
  ]);

  const handleItemPointerDown = useCallback(
    (
      e: ReactPointerEvent<Element>,
      annotation: PdfImportedAnnotation,
      selected: boolean,
    ) => {
      if (!interactive || e.button !== 0) return;
      const selectionMode = selectionModeForModifiers(e, selected);
      if (selectionMode !== "replace") {
        e.preventDefault();
        e.stopPropagation();
        // The browser still fires a click after this pointerdown. Consume it:
        // by click time the selection state has updated, so handleClick would
        // recompute the mode from the fresh `selected` prop and invert this
        // dispatch (shift-add would immediately shift-subtract).
        suppressItemClickRef.current = true;
        selectImportedAnnotations([annotation.id], {
          subtype: annotation.subtype,
          selectionMode,
        });
        return;
      }
      e.stopPropagation();
      const alreadySelected = effectiveSelectedAnnotationIds.has(annotation.id);
      const nextIds = alreadySelected
        ? Array.from(effectiveSelectedAnnotationIds)
        : [annotation.id];
      if (!alreadySelected) {
        selectImportedAnnotations([annotation.id], {
          subtype: annotation.subtype,
        });
      }
      if (!canEdit) return;
      // Begin the move with the post-click membership so a fresh click drags
      // the annotation it just selected (and a click inside a multi-selection
      // group-moves the whole group).
      const nextSet = new Set(nextIds);
      const moveMembers = visibleAnnotations.filter((candidate) =>
        nextSet.has(candidate.id),
      );
      // Selection stands, but a drag may not start when any member's raster
      // can't be replaced by a faithful live repaint.
      if (!moveMembers.every(canRepaintImportedAnnotation)) return;
      const moveBBox = unionBBox(
        moveMembers.map(
          (candidate) =>
            scaledImportedAnnotationBox(candidate, safeScale) as BBox,
        ),
      );
      if (!moveBBox) return;
      beginMove(e, {
        memberIds: moveMembers.map((candidate) => candidate.id),
        unionBBox: moveBBox,
        isGroup: moveMembers.length > 1,
        sessionAngleDeg: sessionAngle,
      });
    },
    [
      beginMove,
      canEdit,
      effectiveSelectedAnnotationIds,
      interactive,
      safeScale,
      selectImportedAnnotations,
      sessionAngle,
      visibleAnnotations,
    ],
  );

  const handleHandlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGElement>, handleId: string) => {
      if (!canEdit || !selectionBBox || !selectionTransformable) return;
      suppressLayerClickRef.current = true;
      const options = {
        memberIds: selectedAnnotations.map((annotation) => annotation.id),
        unionBBox: selectionBBox,
        isGroup: selectedAnnotations.length > 1,
        sessionAngleDeg: sessionAngle,
      };
      if (handleId === "mtr") {
        setPillVisible(true);
        beginRotate(e, options);
        return;
      }
      beginResize(e, handleId as ResizeHandleId, options);
    },
    [
      beginResize,
      beginRotate,
      canEdit,
      selectedAnnotations,
      selectionBBox,
      selectionTransformable,
      sessionAngle,
    ],
  );

  const handleRotationHover = useCallback((hovered: boolean) => {
    if (hoverTimerRef.current) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    if (hovered) {
      hoverTimerRef.current = setTimeout(
        () => setPillVisible(true),
        HOVER_INTENT_MS,
      );
    } else {
      hoverTimerRef.current = setTimeout(
        () => setPillVisible(false),
        HOVER_GRACE_MS,
      );
    }
  }, []);
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  const handlePillCommit = useCallback(
    (typedDeg: number) => {
      if (
        !canEdit ||
        !selectionBBox ||
        selectedAnnotations.length === 0 ||
        !selectionTransformable
      ) {
        return;
      }
      const delta = typedDeg - sessionAngle;
      if (delta !== 0) {
        const updates = buildEditUpdates(
          selectedAnnotations.map((annotation) => annotation.id),
          {
            kind: "rotate",
            angleDeg: delta,
            cx: selectionBBox.left + selectionBBox.width / 2,
            cy: selectionBBox.top + selectionBBox.height / 2,
          },
        );
        if (updates.length > 0) onCommitEdits?.(updates);
      }
      setSessionAngle(normalizeDegrees(typedDeg));
    },
    [
      buildEditUpdates,
      canEdit,
      onCommitEdits,
      selectedAnnotations,
      selectionBBox,
      selectionTransformable,
      sessionAngle,
    ],
  );

  if (!width || !height || annotations.length === 0) return null;

  const isRotating = session?.mode === "rotate";
  const liveTransform = session?.transform ?? null;
  const sessionMemberIds = session ? new Set(session.memberIds) : null;
  const baseAngle =
    selectedAnnotations.length === 1
      ? normalizeDegrees(selectedAnnotations[0]!.rotation)
      : 0;
  const overlayBBox: BBox | null =
    selectionBBox && liveTransform && liveTransform.kind !== "rotate"
      ? transformedBBox(selectionBBox, liveTransform)
      : selectionBBox;
  const overlayAngle =
    liveTransform && liveTransform.kind === "rotate"
      ? baseAngle + liveTransform.angleDeg
      : baseAngle;
  const pillAngle = isRotating
    ? (session?.liveAngleDeg ?? sessionAngle)
    : sessionAngle;

  // Mask + live repaint: any stored edit, any in-flight transform, or a
  // faithful-repaint selection. Hidden = mask only.
  const isMasked = (annotation: PdfImportedAnnotation) =>
    annotation.hidden ||
    isImportedAnnotationEdited(annotation) ||
    Boolean(sessionMemberIds?.has(annotation.id)) ||
    (interactive &&
      effectiveSelectedAnnotationIds.has(annotation.id) &&
      canRepaintFaithfully(annotation));
  const maskedAnnotations = annotations.filter(isMasked);
  const livePaintedAnnotations = visibleAnnotations.filter(isMasked);
  const sessionPainted = sessionMemberIds
    ? livePaintedAnnotations.filter((annotation) =>
        sessionMemberIds.has(annotation.id),
      )
    : [];
  const staticPainted = sessionMemberIds
    ? livePaintedAnnotations.filter(
        (annotation) => !sessionMemberIds.has(annotation.id),
      )
    : livePaintedAnnotations;

  return (
    <>
      {/* Paint layer: masks + live repaints sit between the detail tiles
          (z-3) and the stroke layer (z-5) so they replace only the baked
          raster copy — user strokes, search highlights (z-9), and pins
          (z-50) keep compositing above them. */}
      <div
        data-pdf-imported-annotation-paint-layer
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          pointerEvents: "none",
          zIndex: 4,
        }}
      >
        <svg
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
            pointerEvents: "none",
          }}
        >
          {maskedAnnotations.map((annotation) => (
            <ImportedAnnotationMaskRect
              key={`mask-${annotation.id}`}
              annotation={annotation}
              userScale={safeScale}
            />
          ))}
          {staticPainted.map((annotation) => (
            <ImportedAnnotationLivePaint
              key={`live-${annotation.id}`}
              annotation={annotation}
              userScale={safeScale}
            />
          ))}
          {session && liveTransform && sessionPainted.length > 0 ? (
            <g
              data-pdf-imported-annotation-transform-preview=""
              transform={svgTransformAttribute(liveTransform)}
              style={{ pointerEvents: "none" }}
            >
              {sessionPainted.map((annotation) => (
                <ImportedAnnotationLivePaint
                  key={`session-${annotation.id}`}
                  annotation={annotation}
                  userScale={safeScale}
                />
              ))}
            </g>
          ) : null}
        </svg>
      </div>

      <div
        ref={layerRef}
        data-pdf-imported-annotation-layer
        data-pdf-imported-annotation-count={annotations.length}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width,
          height,
          pointerEvents: "none",
          zIndex: 60,
        }}
        onClick={
          interactive
            ? (e) => {
                if (suppressLayerClickRef.current) {
                  suppressLayerClickRef.current = false;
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
            selected={effectiveSelectedAnnotationIds.has(annotation.id)}
            interactive={interactive}
            canEdit={canEdit}
            userScale={safeScale}
            pageKey={pageKey}
            onSelect={(id, selectionMode = "replace") => {
              const nextAnnotation = id
                ? visibleAnnotations.find((candidate) => candidate.id === id)
                : null;
              selectImportedAnnotations(id ? [id] : [], {
                subtype: nextAnnotation?.subtype ?? null,
                selectionMode,
              });
            }}
            onPointerDownItem={handleItemPointerDown}
            onItemClick={() => {
              if (suppressItemClickRef.current) {
                suppressItemClickRef.current = false;
                return true;
              }
              return false;
            }}
          />
        ))}

        {/* After the items in DOM order so the transform handles win
            hit-testing over item paths. */}
        <svg
          ref={svgRef}
          data-pdf-imported-annotation-edit-layer
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            overflow: "visible",
            pointerEvents: "none",
          }}
        >
          {interactive && overlayBBox ? (
            <SelectionOverlay
              bbox={overlayBBox}
              angle={overlayAngle}
              inverseScale={inverseScale}
              isGroupSelection={selectedAnnotations.length > 1}
              hideHandles={!canEdit || !selectionTransformable}
              onHandlePointerDown={handleHandlePointerDown}
              onRotationHandleHover={handleRotationHover}
            />
          ) : null}
        </svg>

        {canEdit && selectionTransformable && selectionBBox ? (
          <RotationInputField
            svgRef={svgRef}
            hostEl={hostEl}
            angle={pillAngle}
            isRotating={Boolean(isRotating)}
            isVisible={pillVisible || Boolean(isRotating)}
            shapeCenterPagePx={{
              x: selectionBBox.left + selectionBBox.width / 2,
              y: selectionBBox.top + selectionBBox.height / 2,
            }}
            onCommit={handlePillCommit}
            onCancel={() => setPillVisible(false)}
            onHoverChange={handleRotationHover}
          />
        ) : null}
      </div>
    </>
  );
}
