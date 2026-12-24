"use client";
import { useLayoutEffect, useRef, useState, type HTMLAttributes } from "react";
import {
  BOX_MOVE_GRIP_ICON_PX,
  BOX_MOVE_GRIP_PHONE_ICON_PX,
  BOX_MOVE_GRIP_PHONE_PX,
  BOX_MOVE_GRIP_PX,
  boxMoveGripPlacement,
} from "@/vendor/survey-viewer/src/utils/boxDragMove.js";
import { MOVE_GRIP_SPOTS, pickMoveGripSpot } from "@/vendor/survey-viewer/src/utils/moveGripRoom.js";
import type { MoveZone } from "./group-transform";
import { grabberRoom } from "./rotate-room";
import { HANDLE_EDGE, HANDLE_FILL } from "./selection-handle-look";

type Props = Pick<
  HTMLAttributes<HTMLDivElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
> & {
  /** The pick's own box, with no padding. */
  bounds: MoveZone;
  /** Page units per screen pixel. */
  scale: number;
  /** The same for the grabbers, which shrink when zoomed far out. */
  handleScale: number;
  /** The phone's larger grabbers. */
  phone: boolean;
  /** During a drag it is out of sight, but it stays: it holds the finger. */
  hidden: boolean;
};

/**
 * A finger's Move grip (Survey's MoveGripSpot.jsx and SVGAnnotationLayer.jsx):
 * the turn grabber's twin, above the pick. When something covers that spot it
 * takes the next free one beside or below the pick.
 */
export function MoveGrip({ bounds, scale, handleScale, phone, hidden, ...press }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState(0);
  const options = {
    inverseScale: scale,
    handleScale,
    sizePx: phone ? BOX_MOVE_GRIP_PHONE_PX : BOX_MOVE_GRIP_PX,
    iconPx: phone ? BOX_MOVE_GRIP_PHONE_ICON_PX : BOX_MOVE_GRIP_ICON_PX,
  };
  const above = boxMoveGripPlacement(bounds, { ...options, above: true });
  const below = boxMoveGripPlacement(bounds, options);
  const key = above && below ? [above.cx, above.cy, below.cy, scale, hidden].join() : "";

  useLayoutEffect(() => {
    const grip = node.current;
    const page = grip?.offsetParent;
    const viewer = grip?.closest('[data-testid="viewer-viewport"]');
    if (!grip || !page || !viewer || !above || !below || hidden) return;
    const spotFree = grabberRoom(grip.ownerDocument, viewer);
    const check = () => {
      const at = page.getBoundingClientRect();
      const turn = page.querySelector('[data-selection-handle="rotate"], [data-pdf-imported-annotation-rotation-handle]')?.getBoundingClientRect();
      setSpot(
        pickMoveGripSpot({
          points: MOVE_GRIP_SPOTS.map(({ above: over, side }) => ({
            x: at.left + (above.cx + side * scale) / scale,
            y: at.top + (over ? above.cy : below.cy) / scale,
          })),
          rotate: turn && turn.width > 0 ? { x: turn.left + turn.width / 2, y: turn.top + turn.height / 2 } : null,
          radius: above.r / scale,
          spotFree,
        }),
      );
    };
    // After the turn grabber has picked its own side: it looks on the next
    // frame, and once more 250 ms after a pick.
    let frame = 0;
    const soon = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          frame = 0;
          check();
        });
      });
    };
    soon();
    const settle = setTimeout(check, 300);
    window.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      window.removeEventListener("scroll", soon, true);
      window.removeEventListener("resize", soon);
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
    // `key` stands for the two placements, which are new objects each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!above || !below) return null;
  const { above: over, side } = MOVE_GRIP_SPOTS[spot]!;
  const at = over ? above : below;
  return (
    <div
      {...press}
      ref={node}
      role="button"
      aria-label="Move"
      data-box-move-grip=""
      data-pan-interactive="true"
      style={{
        position: "absolute",
        left: at.cx + side * scale - at.hit / 2,
        top: at.cy - at.hit / 2,
        width: at.hit,
        height: at.hit,
        display: "grid",
        placeItems: "center",
        borderRadius: "50%",
        cursor: "move",
        touchAction: "none",
        opacity: hidden ? 0 : 1,
        // Under the other grabbers, over every mark.
        zIndex: 65,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: at.r * 2 + handleScale,
          height: at.r * 2 + handleScale,
          boxSizing: "border-box",
          display: "grid",
          placeItems: "center",
          borderRadius: "50%",
          background: HANDLE_FILL,
          border: `${handleScale}px solid ${HANDLE_EDGE}`,
          boxShadow: `0 ${handleScale}px ${5 * handleScale}px rgba(0,0,0,0.25)`,
          color: "#000000",
        }}
      >
        <svg
          viewBox="0 0 24 24"
          width={at.icon}
          height={at.icon}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 2v20M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M5 9l-3 3 3 3M9 5l3-3 3 3" />
        </svg>
      </span>
    </div>
  );
}
