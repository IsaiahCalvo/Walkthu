"use client";
import { useEffect, useRef, useState, type Dispatch } from "react";
import {
  useFloating,
  autoUpdate,
  flip,
  shift,
  arrow,
  offset,
  FloatingPortal,
  FloatingArrow,
} from "@floating-ui/react";
import {
  POPUP_CARD_CLASS,
  POPUP_BODY_CLASS,
  POPUP_BTN_GHOST_CLASS,
  POPUP_TAIL_FILL,
  POPUP_TAIL_STROKE,
} from "./popup-styles";
import { PopupHeader } from "./popup-header";
import { usePopupDrag } from "./popup-drag";
import type { PinLayerAction, PinLayerState } from "./pin-state";
import type { NodeRecord } from "@/lib/walkthroughs";

const POPUP_DRAG_RADIUS_PX = 200; // D-22 / UI-SPEC default

export type PopupProps = {
  walkthroughId: string;
  node: NodeRecord;
  pinElement: HTMLElement | null;
  freshFocus: boolean; // D-04: select-all title on freshly-placed pin
  state: PinLayerState;
  dispatch: Dispatch<PinLayerAction>;
};

export function Popup({
  walkthroughId,
  node,
  pinElement,
  freshFocus,
  state,
  dispatch,
}: PopupProps) {
  const arrowRef = useRef<SVGSVGElement>(null);
  // headerRef is declared here and passed into <PopupHeader> so usePopupDrag can
  // attach pointer listeners to the header element (PATTERNS.md §popup.tsx).
  const headerRef = useRef<HTMLElement | null>(null);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);

  const { refs, floatingStyles, context, update } = useFloating({
    open: true,
    whileElementsMounted: autoUpdate,
    placement: "right-start",
    middleware: [
      offset(12),
      flip({ padding: 16 }),
      shift({ padding: 16 }),
      arrow({ element: arrowRef }),
    ],
    elements: { reference: pinElement },
  });

  // RESEARCH.md Pitfall 5: autoUpdate doesn't watch CSS transform changes.
  // When the pin drags, the parent re-renders us with a new pinElement bounding
  // rect — call update() to reposition. The visual drag offset (below) is applied
  // via inline transform so Floating UI's base anchor stays put.
  useEffect(() => {
    if (state.dragPinId === node.id) update();
  }, [state.dragPinId, node.id, update]);

  usePopupDrag(headerRef, true, POPUP_DRAG_RADIUS_PX, {
    onDragStart: () => setDragOffset({ dx: 0, dy: 0 }),
    onDragMove: (off) => setDragOffset(off),
    // Snap-back: clear inline offset; Floating UI re-anchors on the next frame.
    onDragEnd: () => setDragOffset(null),
  });

  const offsetStyle = dragOffset
    ? { transform: `translate(${dragOffset.dx}px, ${dragOffset.dy}px)` }
    : undefined;

  return (
    <FloatingPortal>
      <div
        ref={refs.setFloating}
        style={{ ...floatingStyles, ...offsetStyle }}
        data-testid="pin-popup"
        data-pin-id={node.id}
        className={POPUP_CARD_CLASS}
      >
        <PopupHeader
          headerRef={headerRef}
          walkthroughId={walkthroughId}
          nodeId={node.id}
          initialTitle={node.title}
          freshFocus={freshFocus}
          dispatch={dispatch}
          onExpandToSidebar={() => {
            // Plan 07 wires the sidebar; dispatch both actions and let pin-layer.tsx route the result.
            dispatch({ type: "SIDEBAR_OPENED", pinId: node.id });
            dispatch({ type: "POPUP_CLOSED", pinId: node.id });
          }}
        />

        <div className={POPUP_BODY_CLASS}>
          {/* PERSISTENT BUTTONS (D-24) — Plans 07/08 will replace these stubs with real handlers. */}
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => {
              /* Plan 08 wires Add media file picker */
            }}
          >
            Add media
          </button>
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => {
              /* Plan 08 wires Add audio modal */
            }}
          >
            Add audio
          </button>
          <button
            type="button"
            data-no-drag
            className={POPUP_BTN_GHOST_CLASS}
            onClick={() => {
              /* Plan 07 wires Add notes — transforms into TipTap editor */
            }}
          >
            Add notes
          </button>
          {/* Plans 07 + 08 mount conditional sections (NOTES editor; MEDIA carousel; AUDIO carousel) here. */}
        </div>

        <FloatingArrow
          ref={arrowRef}
          context={context}
          fill={POPUP_TAIL_FILL}
          stroke={POPUP_TAIL_STROKE}
          strokeWidth={1}
        />
      </div>
    </FloatingPortal>
  );
}
