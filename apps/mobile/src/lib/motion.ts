// The suite's motion rule (docs/suite/SUITE-RULES.md, "Timing"): 150ms for a
// state change, 200ms for things that slide, all on one ease-out curve, and
// every one of them 0 when the phone's "Reduce motion" is on.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Easing } from "react-native";

export const MOTION_STATE_MS = 150;
export const MOTION_SLIDE_MS = 200;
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
