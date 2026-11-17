"use client";

import { useEffect, useRef, useState } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";
import { LaserPointerLayer } from "./laser-pointer-layer";
import { RulerLayer } from "./ruler-layer";
import { setRulerOn, toggleRuler, useRulerOn } from "./ruler";
import { useViewerActiveState } from "./viewer-active-state";

// Laser pointer (flag "laser-pointer") and Ruler (flag "ruler"), both from
// Survey and both Nightly only. Each is a rail switch; neither makes a mark.

const BUTTON =
  "mx-auto flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] hover:text-[var(--text-primary)]";

export function LaserRulerRailButtons() {
  const { isActive } = useViewerActiveState();
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [rulerEnabled, setRulerEnabled] = useState(false);
  const [laserOn, setLaserOn] = useState(false);
  const rulerOn = useRulerOn();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLElement | null>(null);

  // Flags load after the first render so server and browser markup match.
  useEffect(() => {
    queueMicrotask(() => {
      setLaserEnabled(isWebFeatureOn("laser-pointer"));
      setRulerEnabled(isWebFeatureOn("ruler"));
    });
  }, []);

  // The drawing this rail belongs to (cached viewers each have their own).
  useEffect(() => {
    viewportRef.current =
      (rootRef.current
        ?.closest("[data-popup-portal]")
        ?.querySelector('[data-testid="viewer-viewport"]') as HTMLElement | null) ?? null;
  });

  // Escape puts the laser down.
  useEffect(() => {
    if (!laserOn) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLaserOn(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [laserOn]);

  // Leaving the drawing (another tab) puts both away.
  useEffect(() => {
    if (isActive) return;
    queueMicrotask(() => setLaserOn(false));
  }, [isActive]);
  useEffect(() => () => setRulerOn(false), []);

  if (!laserEnabled && !rulerEnabled) return null;

  return (
    <div ref={rootRef} data-rail-extra className="contents">
      {laserEnabled ? (
        <button
          type="button"
          data-testid="laser-pointer-toggle"
          aria-label="Laser pointer"
          aria-pressed={laserOn}
          title={laserOn ? "Put the laser down (Esc)" : "Laser pointer"}
          onClick={() => setLaserOn((on) => !on)}
          className={`${BUTTON} ${laserOn ? "text-[#ff2d2d]" : "text-[var(--text-secondary)]"}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" fill={laserOn ? "currentColor" : "none"} />
            <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
          </svg>
        </button>
      ) : null}
      {rulerEnabled ? (
        <button
          type="button"
          data-testid="ruler-toggle"
          aria-label="Ruler"
          aria-pressed={rulerOn}
          title={rulerOn ? "Put the ruler away" : "Ruler"}
          onClick={toggleRuler}
          className={`${BUTTON} ${rulerOn ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"}`}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
            <path d="M3 16.5 16.5 3 21 7.5 7.5 21Z" />
            <path d="M7 12.5l1.8 1.8M9.8 9.7l1.2 1.2M12.5 7l1.8 1.8M15.3 4.2l1.2 1.2" strokeLinecap="round" />
          </svg>
        </button>
      ) : null}
      <LaserPointerLayer active={laserEnabled && laserOn && isActive} hostRef={viewportRef} />
      <RulerLayer active={rulerEnabled && rulerOn && isActive} hostRef={viewportRef} />
    </div>
  );
}
