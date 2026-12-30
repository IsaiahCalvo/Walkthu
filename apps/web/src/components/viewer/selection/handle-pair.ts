"use client";
import { useLayoutEffect, useRef, useState, type HTMLAttributes, type RefObject } from "react";
import { pickHandlePairPlace } from "@/vendor/survey-viewer/src/utils/moveGripRoom.js";
import { guardRotateFlip } from "@/vendor/survey-viewer/src/utils/rotateGrabberRoom.js";
import { viewRotationOf } from "../page-view-rotation";
import { grabberRoom } from "./rotate-room";

type Point = { x: number; y: number };

/** What a finger's Move grip does with its press. */
export type GripPress = Pick<
  HTMLAttributes<HTMLDivElement>,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
>;

/**
 * Where the rotate handle and the Move grip stand: Survey's rule and Survey's
 * spots (moveGripRoom.js, HandlePair.jsx), so the two always go together. It
 * looks now, on the next frame, once the bars have settled, and on a scroll.
 */
export function useHandlePairPlace<Place extends { rotate: Point | null; move: Point | null }>({
  node,
  own,
  places,
  scale,
  turn = 0,
  radius,
  placeKey,
  paused,
}: {
  /** A handle that is drawn at the current place, to tell where that is on the screen. */
  node: RefObject<HTMLElement | null>;
  own: "rotate" | "move";
  places: readonly Place[];
  /** Page units per screen pixel. */
  scale: number;
  /** Degrees the places' own space is turned on its page. */
  turn?: number;
  /** A disc's radius, in screen pixels. */
  radius: number;
  /** Changes when the frame, the zoom or the drag state does. */
  placeKey: string;
  /** True while a drag holds a handle: it must not move away from the finger. */
  paused: () => boolean;
}): Place {
  const [spot, setSpot] = useState(0);
  const guard = useRef<{ key: string | null; flips: number }>({ key: null, flips: 0 });
  const current = spot < places.length ? spot : 0;
  const lookedFor = useRef<string | null>(null);
  const latest = useRef({ places, scale, turn, radius, paused, own });
  useLayoutEffect(() => {
    latest.current = { places, scale, turn, radius, paused, own };
  });
  useLayoutEffect(() => {
    const check = () => {
      const handle = node.current;
      const viewer = handle?.closest('[data-testid="viewer-viewport"]');
      const now = latest.current;
      const from = now.places[current]?.[now.own];
      if (!handle || !viewer || !from || now.paused()) return;
      const box = handle.getBoundingClientRect();
      const at = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      const rad = ((now.turn + viewRotationOf(handle)) * Math.PI) / 180;
      const toScreen = (point: Point) => {
        const dx = (point.x - from.x) / now.scale;
        const dy = (point.y - from.y) / now.scale;
        return {
          x: at.x + dx * Math.cos(rad) - dy * Math.sin(rad),
          y: at.y + dx * Math.sin(rad) + dy * Math.cos(rad),
        };
      };
      const wanted = pickHandlePairPlace({
        places: now.places,
        current,
        radius: now.radius,
        toScreen,
        spotFree: grabberRoom(handle.ownerDocument, viewer),
      });
      const home = toScreen(now.places[0]![now.own]!);
      const where = `${placeKey}|${Math.round(home.x)},${Math.round(home.y)}`;
      setSpot(guardRotateFlip(guard.current, where, current, wanted));
    };
    // Before the first paint. A look after the pair has moved waits for a frame.
    if (lookedFor.current !== placeKey) check();
    lookedFor.current = placeKey;
    let frame = requestAnimationFrame(() => {
      frame = 0;
      check();
    });
    const settle = setTimeout(check, 250);
    const soon = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        check();
      });
    };
    window.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", soon);
    return () => {
      window.removeEventListener("scroll", soon, true);
      window.removeEventListener("resize", soon);
      if (frame) cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [node, placeKey, current]);
  return places[current]!;
}
