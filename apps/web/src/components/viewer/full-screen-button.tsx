"use client";

import { useState } from "react";
import { canFullScreen, toggleFullScreen, useFullScreen } from "./full-screen";
import { RAIL_BUTTON } from "./zoom-control-primitives";

/** Survey's Full screen button on the right rail: four corners, turned inward to leave. */
export function FullScreenButton() {
  const [can] = useState(() => canFullScreen());
  const on = useFullScreen();
  if (!can) return null;
  const label = on ? "Exit full screen" : "Full screen";
  return (
    <button
      type="button"
      className={RAIL_BUTTON}
      aria-label={label}
      aria-pressed={on}
      data-testid="full-screen-toggle"
      data-tip={label}
      data-tip-side="left"
      onClick={() => void toggleFullScreen()}
    >
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none">
        <path
          d={on ? "M9 4V9H4M20 9H15V4M15 20V15H20M4 15H9V20" : "M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15"}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
