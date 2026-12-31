"use client";
import {
  screenDeltaToLocal,
  unturnedScreenSize,
  viewRotationOf,
  type ViewRotation,
} from "../page-view-rotation";
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch } from "react";
import { nodeForClick } from "./nodes-here";
import { usePinDrag } from "./pin-drag";
import { isStrokeLayerTool } from "../stroke-layer/stroke-layer-model";
import {
  NODE_Z_ABOVE_MARKS,
  NODE_Z_UNDER_MARKUP,
  PIN_CIRCLE_CLASS,
  PIN_DRAG_CLASS,
  PIN_SELECTED_ORBIT_CLASS,
  composePinBoxShadow,
} from "./pin-layer-styles";
// Pin sizing strategy: proportional with the outer zoom layer on zoom-out
// (counterScale = 1, pin shrinks naturally with the floor plan); sub-linear
// on zoom-in (counterScale = 1/sqrt(zoom), pin grows by sqrt(zoom) instead
// of full zoom). User feedback: zoom-out scaling looked right, zoom-in was
// either too big (full proportional) or too small (constant 22px). Sqrt is
// the middle ground and also halves the bilinear upscale factor at zoom-in
// for visibly less blur.
import {
  canonicalToDisplayFraction,
  draggedCanonicalCoordinate,
  pageRotation,
  pinScreenStyle,
} from "./pin-coords";
import type { PinLayerAction } from "./pin-state";
import { saveNodeMove } from "./save-node-move";
import { categoryPictureFailed, useCategoryPicture } from "@/lib/category-picture";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useViewerActiveState } from "../viewer-active-state";
import { useIsReadonly } from "../viewer-mode";
import { useTrackNodeStep } from "./use-node-history";
import type { NodeTypeRecord } from "@/lib/walkthroughs";
import type { PageRotation } from "@walkthrough/shared";
import { idsOnPageOf } from "../selection/one-page-pick";

// YIQ luminance → black or white. Mirrors the helper in templates-panel
// so a transparent-fill node renders a glyph that contrasts against the
// ring color. Inlined (not imported) to keep templates-panel free of
// canvas-side imports.
function pickContrastTextColor(bgHex: string): "#000000" | "#ffffff" {
  const m = bgHex.trim().replace("#", "");
  if (m.length !== 6) return "#000000";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return "#000000";
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#000000" : "#ffffff";
}

export type PinProps = {
  pinId: string;
  title: string;
  xPct: number;
  yPct: number;
  pageIndex: number;
  floorId: string;
  isSelected: boolean;
  isPopupOpen: boolean;
  isDragging: boolean;
  /**
   * Phase 5 Plan 02 — true when the master-audio playhead is currently inside
   * an audio_ranges window for this pin. Drives an accent ring distinct from
   * the selected/popup halos so the user can see which pin is "speaking" as
   * playback advances.
   */
  isPlaybackHighlighted?: boolean;
  /**
   * Phase 5 Plan 02 — called when the user clicks the pin while a playback
   * recording exists. Lets the parent jump the playhead to this pin's
   * audio_ranges start (no-op when no range is bound).
   */
  onPlaybackSeek?: (pinId: string) => void;
  dragEnabled: boolean; // (activeTool in select|pan|place-node) per D-08
  activeTool: import("../viewer-toolbar").ToolId;
  nodeType?: NodeTypeRecord;
  dispatch: Dispatch<PinLayerAction>;
  /** Called when the pin's DOM element mounts/unmounts so <PinLayer> can anchor popups and tooltips. */
  onPinMount: (pinId: string, el: HTMLElement | null) => void;
  /** Called when activeTool === "eraser" and user clicks the pin. D-13 routing. */
  onEraserClick?: (pinId: string) => void;
  cursorOverride?: CSSProperties["cursor"];
  /**
   * Current canvas zoom (transform.scale from the outer zoom layer). The pin
   * itself scales naturally with the zoom layer for proportional sizing.
   * `zoom` is used only by the drag-move handler: pointer dx/dy come in
   * screen-space pixels, but the pin lives inside a CSS-transformed parent,
   * so the pre-transform inline-style delta has to be dx/zoom, dy/zoom for
   * the pin to track the cursor 1:1 at any zoom level.
   */
  zoom?: number;
  /** Moves the whole pick when this Node is dragged as one of several (Survey). */
  pickDrag?: NodePickDrag;
};

/** Moves are page fractions, in the page's own directions. */
export type NodePickDrag = {
  /** False when this Node is not part of a bigger pick, so it moves alone. */
  start: (pinId: string) => boolean;
  move: (dx: number, dy: number) => void;
  end: (dx: number, dy: number) => void;
  cancel: () => void;
};

function PinComponent({
  pinId,
  title,
  xPct,
  yPct,
  pageIndex,
  floorId,
  isSelected,
  isPopupOpen,
  isDragging,
  isPlaybackHighlighted = false,
  onPlaybackSeek,
  dragEnabled,
  activeTool,
  nodeType,
  dispatch,
  onPinMount,
  onEraserClick,
  cursorOverride,
  zoom = 1,
  pickDrag,
}: PinProps) {
  const elRef = useRef<HTMLDivElement>(null);
  const viewerWalkthroughId = useViewerActiveState().walkthroughId;
  const trackNodeStep = useTrackNodeStep();
  // React-tracked hover so we can compose `transform` inline. Tailwind hover
  // utilities can't combine with the inline counter-scale (same property,
  // last write wins).
  const [isHovered, setIsHovered] = useState(false);
  const [viewRotation, setViewRotation] = useState<ViewRotation>(0);
  const [intrinsicPageRotation, setIntrinsicPageRotation] =
    useState<PageRotation>(0);

  const readonly = useIsReadonly();
  const canDrag = dragEnabled && !readonly;
  const draggedRef = useRef(false);
  const draggingPickRef = useRef(false);
  const heldAtRef = useRef<{ dx: number; dy: number } | null>(null);

  // Report the pin element to PinLayer so Popup + PinHoverTooltip can anchor to it.
  const reportMount = useCallback(
    (el: HTMLDivElement | null) => {
      // Keep our internal ref in sync
      (elRef as React.MutableRefObject<HTMLDivElement | null>).current = el;
      onPinMount(pinId, el);
    },
    [pinId, onPinMount],
  );

  // Cleanup: unmount signal when pinId changes or component unmounts.
  useEffect(() => {
    return () => {
      onPinMount(pinId, null);
    };
  }, [pinId, onPinMount]);

  useEffect(() => {
    const wrapper = elRef.current?.closest<HTMLElement>("[data-page-key]");
    if (!wrapper) return;
    const syncRotation = () => {
      setIntrinsicPageRotation(pageRotation(wrapper));
      setViewRotation(viewRotationOf(wrapper));
    };
    syncRotation();
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(syncRotation);
    observer.observe(wrapper, {
      attributes: true,
      attributeFilter: ["data-page-rotation", "data-view-rotation"],
    });
    return () => observer.disconnect();
  }, [floorId, pageIndex]);

  function clearImportedSelection() {
    if (viewerWalkthroughId) {
      dispatchWalkthroughEvent("walkthrough.pdfAnnotations.selection.changed", {
        walkthroughId: viewerWalkthroughId, annotationIds: [],
      });
    }
  }

  /** A screen move as fractions of the page, in the page's own directions. */
  function pageFractionOf(dx: number, dy: number) {
    const wrapper = elRef.current?.closest<HTMLElement>("[data-page-key]");
    if (!wrapper) return { dx: 0, dy: 0 };
    const viewRotation = viewRotationOf(wrapper);
    const size = unturnedScreenSize(wrapper.getBoundingClientRect(), viewRotation);
    const move = screenDeltaToLocal(dx, dy, viewRotation);
    return {
      dx: size.width > 0 ? move.dx / size.width : 0,
      dy: size.height > 0 ? move.dy / size.height : 0,
    };
  }

  function showHeldAt(dx: number, dy: number) {
    const target = elRef.current;
    if (!target) return;
    const safeZoom = Math.max(zoom, 0.01);
    const wrapper = target.closest<HTMLElement>("[data-page-key]");
    const displayed = canonicalToDisplayFraction(
      { xPct, yPct },
      wrapper ? pageRotation(wrapper) : 0,
    );
    const move = screenDeltaToLocal(dx, dy, viewRotationOf(wrapper));
    target.style.left = `calc(${displayed.xPct * 100}% + ${move.dx / safeZoom}px)`;
    target.style.top = `calc(${displayed.yPct * 100}% + ${move.dy / safeZoom}px)`;
  }

  // The answer to its save can write the Node's own spot during a drag.
  useLayoutEffect(() => {
    const held = heldAtRef.current;
    if (held) showHeldAt(held.dx, held.dy);
  });

  usePinDrag(elRef, pinId, canDrag, {
    onDragStart: () => {
      draggedRef.current = true;
      draggingPickRef.current = pickDrag?.start(pinId) ?? false;
      if (draggingPickRef.current) {
        dispatch({ type: "DRAG_STARTED", pinId, keepPick: true });
        return;
      }
      clearImportedSelection();
      dispatch({ type: "DRAG_STARTED", pinId });
    },
    onDragMove: (_id, dx, dy) => {
      if (draggingPickRef.current) {
        const move = pageFractionOf(dx, dy);
        pickDrag?.move(move.dx, move.dy);
        return;
      }
      // Inline style mutation during drag — React doesn't track this, so it's
      // cheap (no re-render per frame). Cleared on DRAG_ENDED.
      //
      // dx/dy are screen-space pointer pixels, but the pin lives inside the
      // outer zoom layer's `transform: scale(zoom)`. CSS percentages resolve
      // against the parent's PRE-transform width, so xPct*100% is in pre-
      // transform pixels too. Adding raw screen-space dx would overshoot the
      // cursor by a factor of `zoom` at zoom > 1 (and undershoot at zoom < 1
      // — the user's "node not following cursor at different zoom" report).
      // Dividing by `zoom` puts the delta back in pre-transform pixels so
      // post-transform the pin tracks the cursor 1:1.
      heldAtRef.current = { dx, dy };
      showHeldAt(dx, dy);
    },
    onDragCancel: () => {
      heldAtRef.current = null;
      if (draggingPickRef.current) pickDrag?.cancel();
      else clearInlineStyles();
      dispatch({ type: "DRAG_ENDED" });
    },
    onDragEnd: async (_id, dx, dy) => {
      heldAtRef.current = null;
      if (draggingPickRef.current) {
        const move = pageFractionOf(dx, dy);
        pickDrag?.end(move.dx, move.dy);
        dispatch({ type: "DRAG_ENDED" });
        return;
      }
      const wrapper = elRef.current?.closest<HTMLElement>("[data-page-key]");
      if (!wrapper) {
        dispatch({ type: "DRAG_ENDED" });
        clearInlineStyles();
        return;
      }
      // A turned page: the move and the box in the page's own directions.
      const viewRotation = viewRotationOf(wrapper);
      const rect = unturnedScreenSize(wrapper.getBoundingClientRect(), viewRotation);
      const move = screenDeltaToLocal(dx, dy, viewRotation);
      // Clamp so the pin's full 22px circle stays inside the canvas. Use
      // offsetWidth/offsetHeight (pre-transform CSS size) so the boundary is
      // 11/wrapper.offsetWidth in xPct units regardless of zoom.
      const halfXFrac = wrapper.offsetWidth > 0 ? 11 / wrapper.offsetWidth : 0;
      const halfYFrac = wrapper.offsetHeight > 0 ? 11 / wrapper.offsetHeight : 0;
      const rotation = pageRotation(wrapper);
      const canonical = draggedCanonicalCoordinate({
        coord: { pageIndex, xPct, yPct },
        dx: move.dx,
        dy: move.dy,
        pageRect: { width: rect.width, height: rect.height },
        rotation,
        halfXFrac,
        halfYFrac,
      });
      const newXPct = canonical.xPct;
      const newYPct = canonical.yPct;

      // Plan 03-09: dispatch optimistic position BEFORE the await so the next
      // render of <PinOverlay> passes the new xPct/yPct as props. Without this,
      // updateNodeAction (which no longer revalidates the route) leaves the
      // client-side initialData.nodes stale until full reload, and clearInlineStyles
      // would write the OLD prop % back — visually snapping the pin to its origin.
      dispatch({ type: "NODE_POSITION_OPTIMISTIC", pinId, xPct: newXPct, yPct: newYPct });
      dispatch({ type: "DRAG_ENDED" });
      clearInlineStyles(newXPct, newYPct);

      await trackNodeStep(() =>
        saveNodeMove({
          walkthroughId: viewerWalkthroughId,
          pinId,
          floorId,
          pageIndex,
          from: { xPct, yPct },
          to: { xPct: newXPct, yPct: newYPct },
          dispatch,
        }),
      );
    },
  });

  function clearInlineStyles(overrideXPct?: number, overrideYPct?: number) {
    // Set inline left/top back to the React-prop-derived percentage rather than
    // blanking them. Blank inline styles resolve to `auto` (= 0) and React's
    // virtual-DOM diff doesn't re-apply `style={circleStyle}` because the
    // virtual `style.left` already matches the prop (no diff = no DOM update).
    // Result: pin would visually snap to (0,0) on drag end. Surfaced during
    // Plan 03-09 manual verification.
    //
    // After a drag-end we pass the optimistic coords explicitly so the inline
    // style matches the position the optimistic state will render to on the
    // next React commit (avoids a one-frame snap-back to the stale prop %).
    const effectiveX = overrideXPct ?? xPct;
    const effectiveY = overrideYPct ?? yPct;
    const target = elRef.current;
    if (target) {
      const wrapper = target.closest<HTMLElement>("[data-page-key]");
      const style = pinScreenStyle(
        { xPct: effectiveX, yPct: effectiveY },
        wrapper ? pageRotation(wrapper) : intrinsicPageRotation,
      );
      target.style.left = style.left;
      target.style.top = style.top;
    }
  }

  function activatePin(at?: { x: number; y: number }) {
    // D-13: eraser tool — route to smart-delete handler; parent decides silent vs confirm.
    if (activeTool === "eraser") {
      onEraserClick?.(pinId);
      return;
    }

    // Phase 5 Plan 02 — also fire the playback seek hook on every click so a
    // pin click during playback jumps the playhead to that pin's audio_ranges
    // start. The parent decides whether the seek is a no-op (no range bound).
    const picked = at ? nodeForClick(pinId, at) : pinId;
    onPlaybackSeek?.(picked);
    clearImportedSelection();
    if (picked !== pinId) {
      dispatch({ type: "POPUP_OPENED", pinId: picked });
      return;
    }

    if (isPopupOpen) {
      // D-02: single-click on a pin whose popup is already open closes it.
      dispatch({ type: "POPUP_CLOSED", pinId });
      return;
    }
    // Selecting a node opens its details popup (POPUP_OPENED also selects it).
    dispatch({ type: "POPUP_OPENED", pinId });
  }

  function togglePinSelection(pin: Element, {
    shiftKey,
    altKey,
  }: {
    shiftKey: boolean;
    altKey: boolean;
  }) {
    if (!shiftKey && !altKey) return;
    const selectionMode = altKey ? "subtract" : isSelected ? "subtract" : "add";
    dispatch({
      type: "MARQUEE_SELECTION_REPLACED",
      pinIds: [pinId],
      annotationIds: [],
      selectionMode,
      onPage: idsOnPageOf(pin),
    });
  }

  function onClick(e: React.MouseEvent) {
    e.stopPropagation();
    // Pointer capture can send a click to the node after it has been dragged.
    if (draggedRef.current || e.detail > 1) return;
    if (activeTool !== "eraser" && (e.shiftKey || e.altKey)) {
      togglePinSelection(e.currentTarget, { shiftKey: e.shiftKey, altKey: e.altKey });
      return;
    }
    activatePin({ x: e.clientX, y: e.clientY });
  }

  function onDoubleClick(e: React.MouseEvent) {
    e.stopPropagation();
    if (activeTool === "eraser" || draggedRef.current || e.shiftKey || e.altKey) return;
    dispatch({ type: "POPUP_OPENED", pinId });
  }

  // Bypass Tailwind shadow-utility conflict (base shadow vs halo shadow share the
  // same property; cascade order — not className order — picks the winner). Build
  // the box-shadow inline so the chosen halo always wins.
  const dragClass = isDragging ? PIN_DRAG_CLASS : "";

  // A node scales with the drawing exactly like an annotation (and like a
  // Survey Marker, drawn in page units): 22 px at 100%, 11 px at 50%, 88 px
  // at 400%. Owner 2026-11-14: nodes must not scale differently from other
  // marks. Hover adds 1.15x.
  const composedScale = isHovered && !isDragging ? 1.15 : 1;
  // On a turned page the node turns back, so its glyph stays upright.
  const composedTransform = `translate(-50%, -50%) scale(${composedScale})${
    viewRotation ? ` rotate(${-viewRotation}deg)` : ""
  }`;

  const pictureUrl = useCategoryPicture(nodeType?.iconSignedUrl);
  const isFullbleed =
    nodeType?.icon_mode === "fullbleed" && Boolean(pictureUrl);
  const iconOffX = nodeType?.icon_offset_x ?? 0;
  const iconOffY = nodeType?.icon_offset_y ?? 0;
  const iconScale = nodeType?.icon_scale ?? 1;
  const iconTransform = `translate(${iconOffX * 50}%, ${iconOffY * 50}%) scale(${iconScale})`;

  // Fullbleed: no border, no background, no clip, no rounding — the uploaded
  // image IS the node, displayed at the same diameter every other node uses.
  // We override the PIN_CIRCLE_CLASS Tailwind defaults via inline style so a
  // transparent-PNG icon (e.g. a camera-shaped PNG) shows as-is.
  // null on `color` / `fill_color` from the DB now means "explicitly
  // transparent" (set via the templates editor's clear-color buttons) —
  // no border / no fill. Only fall back to defaults if the field is
  // genuinely missing (e.g. a row predating the templates editor).
  // A Category that is only a picture has no colours of its own: without the
  // picture its letters take the default ring and fill, or it can't be seen.
  const pictureOnly = Boolean(nodeType?.iconSignedUrl) && !pictureUrl && !nodeType?.color && !nodeType?.fill_color;
  const ringTransparent = !pictureOnly && nodeType?.color === null;
  const fillTransparent = !pictureOnly && nodeType?.fill_color === null;
  const bodyBoxShadow = isFullbleed || ringTransparent
    ? "none"
    : "0 2px 8px rgba(0,0,0,0.3)";
  const ringBoxShadow = composePinBoxShadow({
    isDragging,
    isPlaybackHighlighted,
  });
  const showSelectedOrbit = isSelected || isPopupOpen;
  const circleStyle = {
    ...pinScreenStyle({ xPct, yPct }, intrinsicPageRotation),
    borderColor: isFullbleed
      ? "transparent"
      : ringTransparent
        ? "transparent"
        : (nodeType?.color ?? "var(--accent)"),
    backgroundColor: isFullbleed
      ? "transparent"
      : fillTransparent
        ? "transparent"
        : (nodeType?.fill_color ?? "#ffffff"),
    boxShadow: bodyBoxShadow,
    transform: composedTransform,
    overflow: "visible" as const,
    // Above imported PDF marks, except while a markup tool owns the page.
    zIndex: isStrokeLayerTool(activeTool) ? NODE_Z_UNDER_MARKUP : NODE_Z_ABOVE_MARKS,
    ...(isFullbleed || ringTransparent
      ? {
          borderWidth: 0,
        }
      : {}),
    ...(isFullbleed
      ? {
          borderRadius: 0,
        }
      : {}),
    // Suite rule: grab on anything you can drag, grabbing while it moves.
    cursor:
      cursorOverride ??
      (isDragging ? "grabbing" : canDrag && activeTool !== "eraser" ? "grab" : "pointer"),
  };

  return (
    <div
      ref={reportMount}
      data-pin-id={pinId}
      // Where Survey's History highlight looks for it (historyPageOverlay.js).
      data-anno-id={pinId}
      data-selected={isSelected ? "true" : "false"}
      data-no-pan
      // The engine's touch pan (Survey's PdfjsViewerContainer) leaves a press
      // here alone, so a finger tap stays a click and opens the Node (KAL-959).
      data-pan-interactive="true"
      role="button"
      aria-label={/^node\b/i.test(title.trim()) ? title : `Node ${title}`}
      // The node's own hover preview is its hint; no tooltip chip on top.
      data-tip=""
      tabIndex={0}
      onPointerDownCapture={() => { draggedRef.current = false; }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        e.stopPropagation();
        if (activeTool !== "eraser" && (e.shiftKey || e.altKey)) {
          togglePinSelection(e.currentTarget, { shiftKey: e.shiftKey, altKey: e.altKey });
          return;
        }
        activatePin();
      }}
      // A finger's tap enters and never leaves: the Node stayed grown.
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") setIsHovered(true);
      }}
      onPointerLeave={() => setIsHovered(false)}
      className={`${PIN_CIRCLE_CLASS} ${dragClass}`.trim()}
      style={circleStyle}
    >
      {showSelectedOrbit ? (
        <span
          aria-hidden="true"
          className={PIN_SELECTED_ORBIT_CLASS}
          style={{ inset: "-6px" }}
        />
      ) : null}
      {ringBoxShadow !== "none" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ boxShadow: ringBoxShadow }}
        />
      ) : null}
      {nodeType && pictureUrl ? (
        isFullbleed ? (
          <img
            src={pictureUrl}
              onError={() => categoryPictureFailed(pictureUrl)}
            alt=""
            className="h-full w-full object-contain"
            style={{ transform: iconTransform, transformOrigin: "center center" }}
            draggable={false}
          />
        ) : (
          <span className="absolute inset-0 overflow-hidden rounded-full">
            <img
              src={pictureUrl}
              onError={() => categoryPictureFailed(pictureUrl)}
              alt=""
              className="h-full w-full rounded-full object-cover"
              style={{ transform: iconTransform, transformOrigin: "center center" }}
              draggable={false}
            />
          </span>
        )
      ) : nodeType ? (
        <span
          aria-hidden="true"
          className="flex h-full w-full select-none items-center justify-center font-mono font-bold leading-none"
          style={(() => {
            const computedTextColor = pictureOnly ? "#000000" :
              nodeType.text_color ??
              (fillTransparent
                ? nodeType.color
                  ? pickContrastTextColor(nodeType.color)
                  : "#ffffff"
                : (nodeType.color ?? undefined));
            // Vector-crisp outline for white glyphs on transparent fill.
            // -webkit-text-stroke + paint-order beats text-shadow at this
            // tiny size — no antialiasing fringe.
            const needsOutline =
              fillTransparent &&
              typeof computedTextColor === "string" &&
              computedTextColor.toLowerCase() === "#ffffff";
            return {
              color: computedTextColor,
              fontSize: "9px",
              letterSpacing: 0,
              WebkitTextStroke: needsOutline ? "1px #000" : undefined,
              paintOrder: needsOutline ? "stroke fill" : undefined,
            } as CSSProperties;
          })()}
        >
          {(nodeType.glyph?.trim() || firstLetter(nodeType.name)) ?? ""}
        </span>
      ) : null}
    </div>
  );
}

/** What a Node needs to know of the tool in use. */
const toolKind = (tool: PinProps["activeTool"]) =>
  tool === "eraser" ? "eraser" : isStrokeLayerTool(tool) ? "marks" : "other";

/**
 * A walk can hold 1,500 Nodes, so one that looks and acts the same is not
 * drawn again: going from one drawing tool to the next, or picking one Node,
 * drew them all. The zoom only counts while a Node is held.
 */
export const Pin = memo(PinComponent, (previous, next) => {
  const { activeTool, zoom, ...rest } = next;
  return (
    Object.keys(previous).length === Object.keys(next).length &&
    (Object.keys(rest) as (keyof typeof rest)[]).every((key) => Object.is(previous[key], rest[key])) &&
    toolKind(previous.activeTool) === toolKind(activeTool) &&
    (!next.isDragging || previous.zoom === zoom)
  );
});

function firstLetter(name: string | null | undefined): string {
  if (!name) return "";
  const trimmed = name.trim();
  if (!trimmed) return "";
  // Case-preserving — "alarms" stays "a", "Door" stays "D", emoji stays intact.
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    for (const part of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(trimmed)) {
      return part.segment;
    }
  }
  return Array.from(trimmed)[0] ?? "";
}
