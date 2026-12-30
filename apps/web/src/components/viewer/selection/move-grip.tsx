"use client";
import { useRef, type RefObject } from "react";
import {
  BOX_MOVE_GRIP_HIT_PX,
  BOX_MOVE_GRIP_ICON_PX,
  BOX_MOVE_GRIP_PHONE_ICON_PX,
  BOX_MOVE_GRIP_PHONE_PX,
  BOX_MOVE_GRIP_PX,
  boxMoveGripPlacement,
} from "@/vendor/survey-viewer/src/utils/boxDragMove.js";
import { handlePairGap, handlePairPlaces } from "@/vendor/survey-viewer/src/utils/moveGripRoom.js";
import type { MoveZone } from "./group-transform";
import { useHandlePairPlace, type GripPress } from "./handle-pair";
import { HANDLE_EDGE, HANDLE_FILL } from "./selection-handle-look";

type Look = {
  /** Page units per screen pixel. */
  scale: number;
  /** The same for the grabbers, which shrink when zoomed far out. */
  handleScale: number;
  /** The phone's larger grabbers. */
  phone: boolean;
  /** During a drag it is out of sight, but it stays: it holds the finger. */
  hidden: boolean;
};

/** The Move grip and the rotate handle are twins: their radius, in handle pixels. */
export const pairRadiusPx = (phone: boolean) => (phone ? BOX_MOVE_GRIP_PHONE_PX : BOX_MOVE_GRIP_PX) / 2;

/**
 * A finger's Move grip, with its middle at a point. `turn` undoes the turn of
 * the frame it is drawn in, so its arrows stay upright.
 */
export function GripDisc({
  at,
  scale,
  handleScale,
  phone,
  hidden,
  turn = 0,
  node,
  ...press
}: Look & GripPress & { at: { x: number; y: number }; turn?: number; node?: RefObject<HTMLDivElement | null> }) {
  const disc = pairRadiusPx(phone) * 2 * handleScale;
  const icon = (phone ? BOX_MOVE_GRIP_PHONE_ICON_PX : BOX_MOVE_GRIP_ICON_PX) * handleScale;
  const hit = Math.max(BOX_MOVE_GRIP_HIT_PX * scale, disc);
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
        left: at.x - hit / 2,
        top: at.y - hit / 2,
        width: hit,
        height: hit,
        display: "grid",
        placeItems: "center",
        borderRadius: "50%",
        transform: turn ? `rotate(${turn}deg)` : undefined,
        cursor: "move",
        touchAction: "none",
        pointerEvents: "auto",
        opacity: hidden ? 0 : 1,
        // Under the other grabbers, over every mark.
        zIndex: 65,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: disc + handleScale,
          height: disc + handleScale,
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
          width={icon}
          height={icon}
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

/**
 * The grip of a pick with no rotate handle (a line, a polygon, a callout), in
 * the middle under the pick. With one, RotationHandle draws the two side by side.
 */
export function MoveGrip({
  bounds,
  scale,
  handleScale,
  phone,
  hidden,
  ...press
}: Look & GripPress & {
  /** The pick's own box, with no padding. */
  bounds: MoveZone;
}) {
  const node = useRef<HTMLDivElement>(null);
  const options = { inverseScale: scale, handleScale };
  const above = boxMoveGripPlacement(bounds, { ...options, above: true });
  const below = boxMoveGripPlacement(bounds, options);
  const place = useHandlePairPlace({
    node,
    own: "move",
    places: handlePairPlaces({
      top: { x: above?.cx ?? 0, y: above?.anchorY ?? 0 },
      bottom: { x: below?.cx ?? 0, y: below?.anchorY ?? 0 },
      offset: below ? below.cy - below.anchorY : 0,
      gap: handlePairGap(options),
      rotate: false,
    }),
    scale,
    radius: (pairRadiusPx(phone) * handleScale) / scale,
    placeKey: above && below ? [above.cx, above.cy, below.cy, scale, hidden].join() : "",
    paused: () => hidden,
  });
  if (!above || !below) return null;
  return (
    <GripDisc
      {...press}
      node={node}
      at={place.move!}
      scale={scale}
      handleScale={handleScale}
      phone={phone}
      hidden={hidden}
    />
  );
}
