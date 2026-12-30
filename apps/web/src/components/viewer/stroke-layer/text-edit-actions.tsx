import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  PAGE_CONTROL_EDGE_MARGIN_PX,
  PAGE_CONTROL_GAP_PX,
  PAGE_CONTROL_LEADER_CLEARANCE_PX,
  TEXT_DESCENDER_RATIO,
  placeBesideMark,
  visibleAreaInHost,
} from "@/vendor/survey-viewer/src/utils/pageAnchoredControls.js";
import { useMarkTextTyping } from "../text-typing-store";

/** Survey's sizes: a 20px disc in a 44px target, 8px apart. */
const TARGET = 44;
const PAIR_WIDTH = TARGET * 2 + 8;

/**
 * The cross and the tick beside a text box open for typing, as Survey's: the
 * cross throws away what was typed since the box opened, the tick keeps it.
 * They sit under the box, or above it when the page's edge, the window's or
 * the phone's keyboard is in the way, and never on a callout's leader.
 */
export function TextEditActions({
  box,
  leader = [],
  fontSizePx = 0,
  canMoveUpDown,
  scale,
  onCancel,
  onKeep,
}: {
  box: { x: number; y: number; w: number; h: number };
  /** The open callout's leader, in page px. */
  leader?: ReadonlyArray<{ x: number; y: number }>;
  /** The room under the last line grows with the words, as in Survey. */
  fontSizePx?: number;
  /** False while the box is no taller than its words. */
  canMoveUpDown?: boolean;
  /** Page px in one screen px, so the pair stays one size at every zoom. */
  scale: number;
  onCancel: () => void;
  onKeep: () => void;
}) {
  useMarkTextTyping(canMoveUpDown);
  const pairRef = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number; side: string } | null>(null);
  const leaderKey = leader.map((point) => `${point.x},${point.y}`).join(" ");

  const place = useCallback(() => {
    const host = pairRef.current?.offsetParent;
    const points = leaderKey ? leaderKey.split(" ").map((pair) => pair.split(",").map(Number)) : [];
    setSpot((current) => {
      const next = placeBesideMark({
        mark: { left: box.x, top: box.y, right: box.x + box.w, bottom: box.y + box.h + fontSizePx * TEXT_DESCENDER_RATIO },
        width: PAIR_WIDTH * scale,
        height: TARGET * scale,
        gap: PAGE_CONTROL_GAP_PX * scale,
        area: host instanceof HTMLElement ? visibleAreaInHost(host, PAGE_CONTROL_EDGE_MARGIN_PX * scale) : null,
        avoid: points.slice(1).map(([x, y], index) => ({
          a: { x: points[index]![0]!, y: points[index]![1]! },
          b: { x: x!, y: y! },
        })),
        avoidClearance: PAGE_CONTROL_LEADER_CLEARANCE_PX * scale,
        keepSide: current?.side ?? null,
      });
      return current && current.left === next.left && current.top === next.top && current.side === next.side
        ? current
        : { left: next.left, top: next.top, side: next.side };
    });
  }, [box.x, box.y, box.w, box.h, fontSizePx, leaderKey, scale]);

  useLayoutEffect(place, [place]);
  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        place();
      });
    };
    const viewport = window.visualViewport;
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
    };
  }, [place]);

  return (
    <div
      ref={pairRef}
      data-text-edit-actions=""
      // A control, not the page: without this the page takes the finger for a
      // pan, and a touch never becomes the click both discs wait for.
      data-pan-interactive="true"
      data-side={spot?.side}
      // The box keeps the caret, and the page never sees the press.
      onPointerDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      onMouseDown={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        position: "absolute",
        left: spot?.left ?? box.x,
        top: spot?.top ?? box.y + box.h,
        visibility: spot ? undefined : "hidden",
        width: PAIR_WIDTH,
        height: TARGET,
        display: "flex",
        justifyContent: "space-between",
        transform: `scale(${scale})`,
        transformOrigin: "0 0",
        zIndex: 69,
        pointerEvents: "auto",
      }}
    >
      <ActionDisc label="Discard changes" onPress={onCancel} fill="#ffffff" edge="#cbd5e1" ink="#475569">
        <path d="M18 6 6 18M6 6l12 12" />
      </ActionDisc>
      <ActionDisc label="Keep text" onPress={onKeep} fill="#2563eb" edge="#1d4ed8" ink="#ffffff">
        <path d="M20 6 9 17l-5-5" />
      </ActionDisc>
    </div>
  );
}

function ActionDisc({
  label,
  onPress,
  fill,
  edge,
  ink,
  children,
}: {
  label: string;
  onPress: () => void;
  fill: string;
  edge: string;
  ink: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      data-tip={label}
      data-tip-side="below"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onPress();
      }}
      className="flex h-11 w-11 items-center justify-center"
    >
      <span
        className="flex h-5 w-5 items-center justify-center rounded-full"
        style={{ background: fill, border: `1px solid ${edge}`, boxShadow: "0 1px 3px rgba(15,23,42,0.28)" }}
      >
        <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          {children}
        </svg>
      </span>
    </button>
  );
}
