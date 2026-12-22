"use client";

import { TOAST, TOAST_ACTION } from "@/components/toast-look";
import { StackedToast } from "@/components/toast-stack";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import "./marks-hidden.css";

// Nightly "suite-match": Survey's "Marks hidden · Show" note over the page
// (Survey: AppShell's marks-hidden-chip). It wears the app toast's card, with
// Show as the calm text link.

export function MarksHiddenChip() {
  const hidden = useMarksHidden();
  // One row of the viewer's toast stack: it fades in and out instead of
  // cutting, and never covers another toast (toast-stack.tsx).
  return (
    <StackedToast show={hidden}>
      <div role="status" data-marks-hidden-chip="" className={TOAST}>
        <span>Marks and Nodes hidden</span>
        <button type="button" onClick={() => setMarksHidden(false)} className={TOAST_ACTION}>
          Show
        </button>
      </div>
    </StackedToast>
  );
}
