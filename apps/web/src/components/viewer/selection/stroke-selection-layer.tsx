"use client";

// Per-page stroke selection + transform layer.
//
// Renders a second SVG above the pin overlay (z-60 vs the pin overlay's
// z-50) so selection handles win pointer events over the pan/pin layers.
// The container itself is pointer-events:none — only the stroke hit-paths
// and the overlay handles are targets — so empty-area clicks still fall
// through to the pin overlay's marquee, preserving the cross-page selection
// event semantics (walkthrough.annotations.selection.changed).
//
// During a drag the selected strokes render here with a live SVG transform
// while the originals in the base stroke layer are suppressed (no ghosting);
// on commit the transform is baked into the percent geometry and persisted.

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import {
  outlineToSvgPath,
  pointsToSmoothSvgPath,
} from "../stroke-layer/stroke-path";
import { strokeOutlineRings } from "../stroke-layer/stroke-layer-model";
import {
  shapeSvgPath,
  strokeShapeKind,
} from "../stroke-layer/shape-geometry";
import { RotationInputField } from "./rotation-input-field";
import { unionBBox } from "./selection-bbox";
import { SelectionOverlay } from "./selection-overlay";
import {
  normalizeDegrees,
  svgTransformAttribute,
  transformedBBox,
  type BBox,
  type LiveTransform,
  type ResizeHandleId,
} from "./selection-transform-math";
import {
  selectableStrokeMembers,
  transformedStrokePayload,
  type SelectableStrokeMember,
} from "./stroke-selection-model";
import {
  useSelectionTransform,
  type TransformCommit,
} from "./use-selection-transform";

const HOVER_INTENT_MS = 150;
const HOVER_GRACE_MS = 500;

// Pins paint above ink (pin overlay z-[50] vs base ink z-5), so where a
// ribbon crosses a pin marker the pin must keep winning the press. These
// invisible fat hit paths sit above the pin overlay (z-60, so selection
// handles beat pins) and would steal browser hit-testing along the whole
// ribbon — detect the covered pin under the pointer so the press can be
// replayed on it instead of selecting the stroke.
function pinElementAtPoint(clientX: number, clientY: number): Element | null {
  if (typeof document.elementsFromPoint !== "function") return null;
  for (const el of document.elementsFromPoint(clientX, clientY)) {
    const pin = el.closest("[data-pin-id]");
    if (pin) return pin;
  }
  return null;
}

// Replay a pointerdown on the pin the hit path covered. The pin's native
// drag handler takes pointer capture with the copied pointerId, which
// retargets the rest of the still-active pointer stream (move/up/click) to
// the pin — so pin drag AND click-to-open-popup both survive the re-target.
// No preventDefault on the original event: cancelling pointerdown would
// suppress the compatibility click the pin's popup toggle listens for.
function forwardPointerDownTo(target: Element, source: PointerEvent) {
  const EventCtor =
    typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
  target.dispatchEvent(
    new EventCtor("pointerdown", {
      bubbles: true,
      cancelable: true,
      composed: true,
      detail: source.detail,
      button: source.button,
      buttons: source.buttons,
      clientX: source.clientX,
      clientY: source.clientY,
      screenX: source.screenX,
      screenY: source.screenY,
      ctrlKey: source.ctrlKey,
      shiftKey: source.shiftKey,
      altKey: source.altKey,
      metaKey: source.metaKey,
      pointerId: source.pointerId,
      pointerType: source.pointerType,
      isPrimary: source.isPrimary,
    } as PointerEventInit),
  );
}

export type StrokeSelectionLayerProps = {
  pageKey: string;
  isSelectTool: boolean;
  readonly: boolean;
  annotations: AnnotationRecord[];
  selectedAnnotationIds: ReadonlySet<string>;
  onReplaceSelection: (annotationIds: string[]) => void;
  onCommitTransform: (
    updates: Array<{ annotationId: string; stroke: AnnotationStroke }>,
  ) => void;
  /** Ids being live-transformed on this page (base layer hides them). */
  onTransformingIdsChange: (
    pageKey: string,
    ids: ReadonlySet<string> | null,
  ) => void;
};

export function StrokeSelectionLayer({
  pageKey,
  isSelectTool,
  readonly,
  annotations,
  selectedAnnotationIds,
  onReplaceSelection,
  onCommitTransform,
  onTransformingIdsChange,
}: StrokeSelectionLayerProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hostEl, setHostEl] = useState<HTMLElement | null>(null);
  const [pageRect, setPageRect] = useState<{ w: number; h: number }>({
    w: 0,
    h: 0,
  });
  // Session rotation baseline: strokes bake rotation into geometry, so the
  // "current angle" the pill shows accumulates per selection and resets when
  // the selection changes.
  const [sessionAngle, setSessionAngle] = useState(0);
  const [inverseScale, setInverseScale] = useState(1);
  const [pillVisible, setPillVisible] = useState(false);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Same parent-measure pattern as PageStrokeOverlay: the SVG fills the
  // [data-page-key] wrapper, so parent bbox = the stroke coordinate space.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const parent = svg.parentElement;
    if (!parent) return;
    setHostEl(parent);
    const measure = () => {
      const rect = parent.getBoundingClientRect();
      setPageRect((prev) =>
        prev.w === rect.width && prev.h === rect.height
          ? prev
          : { w: rect.width, h: rect.height },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [isSelectTool]);

  const members = useMemo(
    () =>
      selectableStrokeMembers({
        annotations,
        pageW: pageRect.w,
        pageH: pageRect.h,
        inverseScale,
      }),
    [annotations, pageRect.w, pageRect.h, inverseScale],
  );

  const selectedMembers = useMemo(
    () => members.filter((m) => selectedAnnotationIds.has(m.id)),
    [members, selectedAnnotationIds],
  );

  const selectionBBox = useMemo(
    () => unionBBox(selectedMembers.map((m) => m.bbox)),
    [selectedMembers],
  );

  // Reset the rotation baseline whenever the selected membership changes.
  // Adjust-during-render (not an effect) so the reset lands in the same
  // commit as the selection change.
  const membershipKey = useMemo(
    () =>
      selectedMembers
        .map((m) => m.id)
        .sort()
        .join("|"),
    [selectedMembers],
  );
  const [prevMembershipKey, setPrevMembershipKey] = useState(membershipKey);
  if (prevMembershipKey !== membershipKey) {
    setPrevMembershipKey(membershipKey);
    setSessionAngle(0);
    setPillVisible(false);
  }

  const commitMembers = useCallback(
    (memberIds: string[], transform: LiveTransform) => {
      const byId = new Map(selectedMembers.map((m) => [m.id, m]));
      const updates: Array<{ annotationId: string; stroke: AnnotationStroke }> =
        [];
      for (const id of memberIds) {
        const member = byId.get(id);
        if (!member) continue;
        updates.push({
          annotationId: id,
          stroke: transformedStrokePayload({
            member,
            transform,
            pageW: pageRect.w,
            pageH: pageRect.h,
          }),
        });
      }
      if (updates.length > 0) onCommitTransform(updates);
    },
    [onCommitTransform, pageRect.h, pageRect.w, selectedMembers],
  );

  const handleCommit = useCallback(
    (commit: TransformCommit) => {
      commitMembers(commit.memberIds, commit.transform);
      if (commit.mode === "rotate" && commit.finalAngleDeg !== null) {
        setSessionAngle(normalizeDegrees(commit.finalAngleDeg));
      }
    },
    [commitMembers],
  );

  const { session, beginMove, beginResize, beginRotate } =
    useSelectionTransform({
      svgRef,
      pageW: pageRect.w,
      pageH: pageRect.h,
      onCommit: handleCommit,
    });

  // Tell the base layer which strokes to hide while a drag previews here.
  const sessionIdsKey = session ? session.memberIds.join("|") : null;
  useEffect(() => {
    if (!sessionIdsKey) {
      onTransformingIdsChange(pageKey, null);
      return;
    }
    onTransformingIdsChange(pageKey, new Set(sessionIdsKey.split("|")));
    return () => onTransformingIdsChange(pageKey, null);
  }, [onTransformingIdsChange, pageKey, sessionIdsKey]);

  // Zoom-invariant handle sizing: inverseScale = page px per screen px =
  // userScale × the live zoom-layer CSS transform, read straight off the
  // DOM (clientWidth is layout px, the bounding rect includes the live
  // transform). Sampled per frame while a selection is visible so handles
  // stay correctly sized even during the transform-ref zoom gesture window
  // before React state syncs.
  const hasSelection = selectedMembers.length > 0;
  useEffect(() => {
    if (!isSelectTool || !hasSelection) return;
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
  }, [isSelectTool, hasSelection]);

  const beginOptions = useCallback(() => {
    if (!selectionBBox) return null;
    return {
      memberIds: selectedMembers.map((m) => m.id),
      unionBBox: selectionBBox,
      isGroup: selectedMembers.length > 1,
      sessionAngleDeg: sessionAngle,
    };
  }, [selectionBBox, selectedMembers, sessionAngle]);

  const handleStrokePointerDown = useCallback(
    (e: ReactPointerEvent<SVGPathElement>, member: SelectableStrokeMember) => {
      if (e.button !== 0) return;

      const coveredPin = pinElementAtPoint(e.clientX, e.clientY);
      if (coveredPin) {
        // Mirror a direct pin press: the pin's own handler stops propagation,
        // so ancestors must not also react to this one.
        e.stopPropagation();
        forwardPointerDownTo(coveredPin, e.nativeEvent);
        return;
      }

      e.stopPropagation();
      e.preventDefault();

      const alreadySelected = selectedAnnotationIds.has(member.id);
      let nextIds: string[];
      if (e.altKey) {
        nextIds = Array.from(selectedAnnotationIds).filter(
          (id) => id !== member.id,
        );
      } else if (e.shiftKey) {
        nextIds = alreadySelected
          ? Array.from(selectedAnnotationIds).filter((id) => id !== member.id)
          : [...selectedAnnotationIds, member.id];
      } else {
        nextIds = alreadySelected
          ? Array.from(selectedAnnotationIds)
          : [member.id];
      }
      if (
        nextIds.length !== selectedAnnotationIds.size ||
        nextIds.some((id) => !selectedAnnotationIds.has(id))
      ) {
        onReplaceSelection(nextIds);
      }
      if (readonly || e.altKey || !nextIds.includes(member.id)) return;

      // Begin a move drag with the post-click selection so a fresh click
      // immediately drags the stroke it selected.
      const nextSet = new Set(nextIds);
      const moveMembers = members.filter((m) => nextSet.has(m.id));
      const moveBBox = unionBBox(moveMembers.map((m) => m.bbox));
      if (!moveBBox) return;
      beginMove(e, {
        memberIds: moveMembers.map((m) => m.id),
        unionBBox: moveBBox,
        isGroup: moveMembers.length > 1,
        sessionAngleDeg: sessionAngle,
      });
    },
    [
      beginMove,
      members,
      onReplaceSelection,
      readonly,
      selectedAnnotationIds,
      sessionAngle,
    ],
  );

  const handleHandlePointerDown = useCallback(
    (e: ReactPointerEvent<SVGElement>, handleId: string) => {
      if (readonly) return;
      const options = beginOptions();
      if (!options) return;
      if (handleId === "mtr") {
        setPillVisible(true);
        beginRotate(e, options);
        return;
      }
      beginResize(e, handleId as ResizeHandleId, options);
    },
    [beginOptions, beginResize, beginRotate, readonly],
  );

  // Rotation pill hover-intent: show after 150ms over the handle, keep for a
  // 500ms grace period after leaving so the cursor can travel to the pill.
  const handleRotationHover = useCallback(
    (hovered: boolean) => {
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
    },
    [],
  );
  useEffect(
    () => () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    },
    [],
  );

  const handlePillCommit = useCallback(
    (typedDeg: number) => {
      if (!selectionBBox || selectedMembers.length === 0) return;
      const delta = typedDeg - sessionAngle;
      if (delta !== 0) {
        commitMembers(
          selectedMembers.map((m) => m.id),
          {
            kind: "rotate",
            angleDeg: delta,
            cx: selectionBBox.left + selectionBBox.width / 2,
            cy: selectionBBox.top + selectionBBox.height / 2,
          },
        );
      }
      setSessionAngle(normalizeDegrees(typedDeg));
    },
    [commitMembers, selectedMembers, selectionBBox, sessionAngle],
  );

  if (!isSelectTool) return null;

  const isRotating = session?.mode === "rotate";
  const liveTransform = session?.transform ?? null;
  const overlayBBox: BBox | null =
    selectionBBox && liveTransform && liveTransform.kind !== "rotate"
      ? transformedBBox(selectionBBox, liveTransform)
      : selectionBBox;
  const overlayAngle =
    liveTransform && liveTransform.kind === "rotate"
      ? liveTransform.angleDeg
      : 0;
  const sessionMemberIds = session ? new Set(session.memberIds) : null;
  const pillAngle = isRotating
    ? (session?.liveAngleDeg ?? sessionAngle)
    : sessionAngle;

  return (
    <svg
      ref={svgRef}
      data-stroke-selection-layer={pageKey}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        overflow: "visible",
        // Container never captures events: only hit-paths and handles do, so
        // marquee/pan/pin interactions on empty page area keep working.
        pointerEvents: "none",
        // Above the pin overlay (z-50) so handles win pointer events.
        zIndex: 60,
      }}
    >
      {pageRect.w > 0 ? (
        <>
          {/* Invisible fat hit-paths — click/drag targets for strokes. */}
          {members.map((member) => (
            <StrokeHitPath
              key={member.id}
              member={member}
              pageW={pageRect.w}
              pageH={pageRect.h}
              isSelected={selectedAnnotationIds.has(member.id)}
              readonly={readonly}
              onPointerDown={handleStrokePointerDown}
            />
          ))}

          {/* Live drag preview: selected strokes re-render here with the
              in-progress transform while the base layer hides them. */}
          {session && liveTransform && sessionMemberIds ? (
            <g
              data-stroke-transform-preview=""
              transform={svgTransformAttribute(liveTransform)}
              style={{ pointerEvents: "none" }}
            >
              {selectedMembers
                .filter((m) => sessionMemberIds.has(m.id))
                .map((member) => (
                  <StrokePreviewPath
                    key={`preview-${member.id}`}
                    member={member}
                    pageW={pageRect.w}
                    pageH={pageRect.h}
                  />
                ))}
            </g>
          ) : null}

          {overlayBBox ? (
            <SelectionOverlay
              bbox={overlayBBox}
              angle={overlayAngle}
              inverseScale={inverseScale}
              isGroupSelection={selectedMembers.length > 1}
              hideHandles={readonly}
              onHandlePointerDown={handleHandlePointerDown}
              onRotationHandleHover={handleRotationHover}
            />
          ) : null}
        </>
      ) : null}

      {!readonly && selectionBBox ? (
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
    </svg>
  );
}

function strokePathD(
  member: SelectableStrokeMember,
  pageW: number,
  pageH: number,
): { d: string; isOutline: boolean } {
  const stroke = member.record.stroke;
  const shapeKind = strokeShapeKind(stroke);
  if (shapeKind) {
    // Shapes hit-test on their stroked border (isOutline stays false so the
    // fat transparent hit-path uses stroke geometry, not fill).
    return {
      d: shapeSvgPath({
        kind: shapeKind,
        points: stroke.points,
        pageW,
        pageH,
        widthPx: member.widthPx,
      }),
      isOutline: false,
    };
  }
  const rings = strokeOutlineRings(stroke);
  if (rings) {
    return { d: outlineToSvgPath(rings, pageW, pageH), isOutline: true };
  }
  return {
    d: pointsToSmoothSvgPath(stroke.points, pageW, pageH),
    isOutline: false,
  };
}

function StrokeHitPath({
  member,
  pageW,
  pageH,
  isSelected,
  readonly,
  onPointerDown,
}: {
  member: SelectableStrokeMember;
  pageW: number;
  pageH: number;
  isSelected: boolean;
  readonly: boolean;
  onPointerDown: (
    e: ReactPointerEvent<SVGPathElement>,
    member: SelectableStrokeMember,
  ) => void;
}) {
  const { d, isOutline } = strokePathD(member, pageW, pageH);
  if (!d) return null;
  return (
    <path
      data-stroke-hit-path={member.id}
      d={d}
      fill={isOutline ? "transparent" : "none"}
      stroke="transparent"
      strokeWidth={Math.max(member.widthPx + 8, 14)}
      strokeLinecap="round"
      strokeLinejoin="round"
      vectorEffect="non-scaling-stroke"
      style={{
        // "stroke" keeps the target on the ink ribbon so empty bbox areas
        // still marquee; outline strokes are filled shapes so use full hit.
        pointerEvents: isOutline ? "auto" : "stroke",
        cursor: isSelected && !readonly ? "move" : "pointer",
      }}
      onPointerDown={(e) => onPointerDown(e, member)}
    />
  );
}

function StrokePreviewPath({
  member,
  pageW,
  pageH,
}: {
  member: SelectableStrokeMember;
  pageW: number;
  pageH: number;
}) {
  const stroke = member.record.stroke;
  const shapeKind = strokeShapeKind(stroke);
  if (shapeKind) {
    return (
      <path
        d={shapeSvgPath({
          kind: shapeKind,
          points: stroke.points,
          pageW,
          pageH,
          widthPx: stroke.widthPx,
        })}
        stroke={stroke.color}
        strokeOpacity={stroke.opacity}
        strokeWidth={stroke.widthPx}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    );
  }
  const rings = strokeOutlineRings(stroke);
  if (rings) {
    return (
      <path
        d={outlineToSvgPath(rings, pageW, pageH)}
        fill={stroke.color}
        fillOpacity={stroke.opacity}
        fillRule="evenodd"
        stroke="none"
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    );
  }
  return (
    <path
      d={pointsToSmoothSvgPath(stroke.points, pageW, pageH)}
      stroke={stroke.color}
      strokeOpacity={stroke.opacity}
      strokeWidth={stroke.widthPx}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  );
}
