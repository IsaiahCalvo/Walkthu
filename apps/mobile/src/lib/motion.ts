// The suite's motion rule (docs/suite/SUITE-RULES.md, "Timing"): 150ms for a
// state change, 200ms for things that slide, 300ms for a section that folds
// open or shut, all on one ease-out curve, and every one of them 0 when the
// phone's "Reduce motion" is on.
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Easing, LayoutAnimation, type LayoutAnimationConfig } from "react-native";

export const MOTION_STATE_MS = 150;
export const MOTION_SLIDE_MS = 200;
export const MOTION_COLLAPSE_MS = 300;
export const EASE_OUT = Easing.bezier(0.33, 1, 0.68, 1);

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
export function useLayoutGlide(key: string, reduce: boolean, group = "") {
  const last = useRef<{ key: string; group: string } | null>(null);
  if (!reduce && layoutKeyChanged(last.current, { key, group })) {
    LayoutAnimation.configureNext(layoutGlideConfig());
  }
  useEffect(() => {
    last.current = { key, group };
  }, [key, group]);
}
