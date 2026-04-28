"use client";
import { useCallback, useEffect, useRef, type Dispatch } from "react";
import { usePinDrag } from "./pin-drag";
import {
  PIN_CIRCLE_CLASS,
  PIN_LABEL_CLASS,
  PIN_HALO_SELECTED_CLASS,
  PIN_HALO_POPUP_CLASS,
  PIN_DRAG_CLASS,
  PIN_HOVER_CLASS,
} from "./pin-layer-styles";
import { pinScreenStyle } from "./pin-coords";
import type { PinLayerAction } from "./pin-state";
import { updateNodeAction } from "@/app/actions";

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
  dragEnabled: boolean; // (activeTool in select|pan|place-node) per D-08
  activeTool: import("../viewer-toolbar").ToolId;
  dispatch: Dispatch<PinLayerAction>;
  /** Called when the pin's DOM element mounts/unmounts so <PinLayer> can anchor popups and tooltips. */
  onPinMount: (pinId: string, el: HTMLElement | null) => void;
  /** Called when activeTool === "eraser" and user clicks the pin. D-13 routing. */
  onEraserClick?: (pinId: string) => void;
};

export function Pin({
  pinId,
  title,
  xPct,
  yPct,
  pageIndex,
  floorId,
  isSelected,
  isPopupOpen,
  isDragging,
  dragEnabled,
  activeTool,
  dispatch,
  onPinMount,
  onEraserClick,
}: PinProps) {
  const elRef = useRef<HTMLDivElement>(null);

  // RESEARCH.md Pitfall 4: browser fires onClick after onDoubleClick in sequence.
  // Without this flag, the onClick handler would immediately close the popup that
  // onDoubleClick just opened (the popup-open dispatch + render + click sequence
  // can race within a single 350ms window). Set the flag in onDoubleClick and
  // suppress onClick's popup-close logic for 350ms.
  const justDoubleClickedRef = useRef(false);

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

  usePinDrag(elRef, pinId, dragEnabled, {
    onDragStart: () => {
      dispatch({ type: "DRAG_STARTED", pinId });
    },
    onDragMove: (_id, dx, dy) => {
      // Inline style mutation during drag — React doesn't track this, so it's
      // cheap (no re-render per frame). Cleared on DRAG_ENDED so prop-driven
      // pinScreenStyle() re-takes over once revalidatePath pushes new coords.
      const target = elRef.current;
      if (target) {
        target.style.left = `calc(${xPct * 100}% + ${dx}px)`;
        target.style.top = `calc(${yPct * 100}% + ${dy}px)`;
      }
      // Also move the label — find its sibling span
      const label = target?.nextElementSibling as HTMLElement | null;
      if (label) {
        label.style.left = `calc(${xPct * 100}% + ${dx}px)`;
        label.style.top = `calc(${yPct * 100}% + ${dy}px)`;
      }
    },
    onDragEnd: async (_id, dx, dy) => {
      const wrapper = elRef.current?.closest<HTMLElement>("[data-page-key]");
      if (!wrapper) {
        dispatch({ type: "DRAG_ENDED" });
        clearInlineStyles();
        return;
      }
      const rect = wrapper.getBoundingClientRect();
      const newXPct = clamp01(xPct + dx / rect.width);
      const newYPct = clamp01(yPct + dy / rect.height);

      dispatch({ type: "DRAG_ENDED" });
      clearInlineStyles();

      // Commit to server — optimistic UI already showing the new position.
      // On success, revalidatePath pushes new xPct/yPct as props; on failure,
      // clearing inline styles above already snaps back to original props.
      await updateNodeAction({ nodeId: pinId, xPct: newXPct, yPct: newYPct, pageIndex, floorId });
    },
  });

  function clearInlineStyles() {
    // Set inline left/top back to the React-prop-derived percentage rather than
    // blanking them. Blank inline styles resolve to `auto` (= 0) and React's
    // virtual-DOM diff doesn't re-apply `style={circleStyle}` because the
    // virtual `style.left` already matches the prop (no diff = no DOM update).
    // Result: pin would visually snap to (0,0) on drag end. Surfaced during
    // Plan 03-09 manual verification.
    const pctLeft = `${xPct * 100}%`;
    const pctTop = `${yPct * 100}%`;
    const target = elRef.current;
    if (target) {
      target.style.left = pctLeft;
      target.style.top = pctTop;
    }
    const label = elRef.current?.nextElementSibling as HTMLElement | null;
    if (label) {
      label.style.left = pctLeft;
      label.style.top = pctTop;
    }
    if (typeof window !== "undefined") {
      console.log("[pin:drag:clear-inline]", { pinId, xPct, yPct, pctLeft, pctTop });
    }
  }

  function onClick(e: React.MouseEvent) {
    e.stopPropagation();

    // D-13: eraser tool — route to smart-delete handler; parent decides silent vs confirm.
    if (activeTool === "eraser") {
      onEraserClick?.(pinId);
      return;
    }

    // RESEARCH.md Pitfall 4: suppress the post-dblclick single-click action for 350ms.
    if (justDoubleClickedRef.current) return;
    if (isPopupOpen) {
      // D-02: single-click on a pin whose popup is already open closes it.
      dispatch({ type: "POPUP_CLOSED", pinId });
      return;
    }
    dispatch({ type: "PIN_SELECTED", pinId });
  }

  function onDoubleClick(e: React.MouseEvent) {
    e.stopPropagation();
    // Set the flag so the trailing onClick (fired by the browser right after
    // dblclick) does NOT immediately close the popup we're about to open.
    justDoubleClickedRef.current = true;
    setTimeout(() => {
      justDoubleClickedRef.current = false;
    }, 350);
    // D-01 / D-16: open popup; shift held = multi
    dispatch({ type: "POPUP_OPENED", pinId, multi: e.shiftKey });
  }

  // Bypass Tailwind shadow-utility conflict (base shadow vs halo shadow share the
  // same property; cascade order — not className order — picks the winner). Build
  // the box-shadow inline so the chosen halo always wins.
  const baseShadow = "0 2px 8px rgba(0,0,0,0.3)";
  const haloRing = isPopupOpen
    ? "0 0 0 4px rgba(59,130,246,0.45)"
    : isSelected
      ? "0 0 0 4px rgba(59,130,246,0.35)"
      : null;
  const dragRing = isDragging ? "0 4px 16px rgba(59,130,246,0.4)" : null;
  const boxShadow = [baseShadow, haloRing, dragRing].filter(Boolean).join(", ");
  const dragClass = isDragging ? PIN_DRAG_CLASS : "";

  const circleStyle = { ...pinScreenStyle({ xPct, yPct }), boxShadow };
  const labelStyle = pinScreenStyle({ xPct, yPct });

  return (
    <>
      <div
        ref={reportMount}
        data-pin-id={pinId}
        data-no-pan
        role="button"
        aria-label={`Pin ${title}`}
        tabIndex={-1}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        className={`${PIN_CIRCLE_CLASS} ${PIN_HOVER_CLASS} ${dragClass}`.trim()}
        style={circleStyle}
      />
      {/* Under-pin label is suppressed in v1 — the title only appears in the
          popup header (on double-click) or the sidebar (on expand). The hover
          tooltip still shows the title on pointer hover. */}
      {isPopupOpen && (
        <span className={PIN_LABEL_CLASS} style={labelStyle}>
          {title || "Untitled node"}
        </span>
      )}
    </>
  );
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}
