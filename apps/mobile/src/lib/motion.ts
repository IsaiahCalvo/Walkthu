// The suite's motion rule (docs/suite/SUITE-RULES.md, "Timing" and "Motion"):
// 150ms for a state change, 100/80ms for a menu, 150/120ms for a dialog and a
// toast, 200ms for a panel, 300ms for a section that folds open or shut, ease
// out coming in and ease in going out, and every one of them 0 when the
// phone's "Reduce motion" is on.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Easing, LayoutAnimation, type LayoutAnimationConfig } from "react-native";

export const MOTION_STATE_MS = 150;
export const MOTION_SLIDE_MS = 200;
export const MOTION_COLLAPSE_MS = 300;

/**
 * The suite's Motion table (docs/suite/SUITE-RULES.md "Motion"), the same
 * numbers as Survey's src/utils/motion.js. Exits are a little faster than
 * entrances, so a closed thing gets out of the way.
 */
export const MOTION_MS = Object.freeze({
  state: 150,
  menu: 100,
  menuExit: 80,
  dialog: 150,
  dialogExit: 120,
  toast: 150,
  toastExit: 120,
  panel: 200,
  panelExit: 150,
  collapse: 300,
  drag: 200,
  /** A press on a glyph tightens at once-ish (80ms) and settles back over 120ms (Survey states.css). */
  pressIn: 80,
  pressOut: 120,
});

export type MotionKind = "menu" | "dialog" | "toast" | "panel";

/** How far a menu and a toast slide as they come (8px) and a toast as it goes (4px). */
export const MENU_SHIFT = 8;
export const TOAST_SHIFT = 8;
export const TOAST_EXIT_SHIFT = 4;
/** A dialog grows from 98% as it fades in. */
export const DIALOG_SCALE = 0.98;
/** A glyph button tightens to 92% while pressed. */
export const PRESS_SCALE = 0.92;

/** How long a toast stays (Survey / Drawboard: info and success 3s, warn and error 9s). */
export const TOAST_DURATION_MS = Object.freeze({ info: 3000, success: 3000, warn: 9000, error: 9000 });

/** The entrance time of a kind of motion, or 0 under Reduce motion. */
export function enterMs(kind: MotionKind, reduce: boolean): number {
  return reduce ? 0 : MOTION_MS[kind];
}

/** The exit time of a kind of motion, or 0 under Reduce motion. */
export function exitMs(kind: MotionKind, reduce: boolean): number {
  return reduce ? 0 : MOTION_MS[`${kind}Exit`];
}

/** cubic-bezier(0.33, 1, 0.68, 1): things that arrive. */
export const EASE_OUT_POINTS = [0.33, 1, 0.68, 1] as const;
/** cubic-bezier(0.32, 0, 0.67, 0): things that leave. */
export const EASE_IN_POINTS = [0.32, 0, 0.67, 0] as const;
export const EASE_OUT = Easing.bezier(...EASE_OUT_POINTS);
export const EASE_IN = Easing.bezier(...EASE_IN_POINTS);

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setReduce(on));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

/**
 * The native collapse glide (owner 2026-12-02: nothing jumps or shoves): what
 * moves slides to its new place, what comes fades in, what goes fades out,
 * on --motion-collapse. LayoutAnimation runs on the native side and only
 * offers named curves; easeOut is the nearest to the suite's ease out.
 */
export function layoutGlideConfig(): LayoutAnimationConfig {
  return {
    duration: MOTION_COLLAPSE_MS,
    create: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
    update: { type: LayoutAnimation.Types.easeOut },
    delete: { type: LayoutAnimation.Types.easeOut, property: LayoutAnimation.Properties.opacity },
  };
}

/**
 * Survey's rail tool group (mobile/useRailGroupMotion.js): the group's box
 * opens, closes and changes height over 200ms ease in out, a tool that only
 * the new group has grows in from its slot, one only the old group had goes
 * out. LayoutAnimation's nearest: a 200ms ease in out with the tools fading.
 */
export function railGroupGlideConfig(): LayoutAnimationConfig {
  return {
    duration: 200,
    create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.scaleXY },
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.scaleXY },
  };
}

/**
 * True when a layout key changed since the last commit (not on the first
 * one), within the same group: a sheet opening or switching is a group
 * change and slides on its own, so only changes inside one sheet glide.
 */
export function layoutKeyChanged(
  previous: { key: string; group: string } | null,
  next: { key: string; group: string },
) {
  return previous !== null && previous.group === next.group && previous.key !== next.key;
}

/**
 * Glides the next layout whenever `key` changes: give it whatever moves the
 * rows below (a banner's text, whether an error shows, how many rows there
 * are). It is read while React renders that change, so the native layout of
 * the same commit glides. Reduce motion: the change lands at once.
 */
export function useLayoutGlide(key: string, reduce: boolean, group = "", config: () => LayoutAnimationConfig = layoutGlideConfig) {
  const last = useRef<{ key: string; group: string } | null>(null);
  if (!reduce && layoutKeyChanged(last.current, { key, group })) {
    LayoutAnimation.configureNext(config());
  }
  useEffect(() => {
    last.current = { key, group };
  }, [key, group]);
}
