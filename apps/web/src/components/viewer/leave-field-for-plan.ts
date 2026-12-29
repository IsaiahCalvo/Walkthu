import { useEffect, type RefObject } from "react";
import { endTypingAfterPress } from "@/vendor/survey-viewer/src/utils/endTypingAfterPress.js";

/**
 * A press on the plan ends the typing in a panel beside it (Notes, Search, a
 * Node's side panel). The plan's tools stop the browser from doing that, so
 * the keys stayed with the field: Delete took letters out of the notes and
 * not the mark just picked, and V or P was typed. A box on the plan itself
 * has its own rules. (The pages are drawn by portals, so the plan's own React
 * handlers don't hear their presses.)
 */
export function useLeaveFieldForPlan(planRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      const plan = planRef.current;
      const field = document.activeElement;
      if (!plan || !(event.target instanceof Node) || !plan.contains(event.target)) return;
      if (!(field instanceof HTMLElement) || plan.contains(field)) return;
      if (!field.matches("input, textarea, [contenteditable]:not([contenteditable='false'])")) return;
      endTypingAfterPress(event, field);
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [planRef]);
}
