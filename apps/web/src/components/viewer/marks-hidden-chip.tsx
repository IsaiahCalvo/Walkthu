"use client";

import { TOAST, TOAST_ACTION, TOAST_SPOT } from "@/components/toast-look";
import { setMarksHidden, useMarksHidden } from "./marks-hidden";
import "./marks-hidden.css";

// Nightly "suite-match": Survey's "Marks hidden · Show" note over the page
// (Survey: AppShell's marks-hidden-chip). It wears the app toast's card, with
// Show as the calm text link.

export function MarksHiddenChip() {
  const hidden = useMarksHidden();
  if (!hidden) return null;
  return (
    <div className={`${TOAST_SPOT} marks-hidden-chip-spot`}>
      <div role="status" data-marks-hidden-chip="" className={TOAST}>
        <span>Marks hidden</span>
        <button type="button" onClick={() => setMarksHidden(false)} className={TOAST_ACTION}>
          Show
        </button>
      </div>
    </div>
  );
}
