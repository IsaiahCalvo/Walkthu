"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isWebFeatureOn } from "@/lib/release-channel";
import { LaserPointerLayer } from "./laser-pointer-layer";
import { LASER_COLOR } from "./laser-trail";
import { RulerLayer } from "./ruler-layer";
import { setRulerOn, toggleRuler, useRulerOn } from "./ruler";
import { useViewerActiveState } from "./viewer-active-state";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import { setLaserOn as setSharedLaserOn, useLaserOn } from "./laser-switch";

// Laser pointer (flag "laser-pointer") and Ruler (flag "ruler"), both from
// Survey and both Nightly only. Each is a rail switch; neither makes a mark.
// With Nightly "suite-match" the two switches move into the tool bar (the
// Laser pointer in the Draw row, the Ruler in the Measure row, as in Survey:
// suite-tool-groups.ts). The layers stay here, and the laser's on/off moves
// into a shared store (laser-switch.ts) so the tool bar can drive it.

const BUTTON =
  "mx-auto flex h-10 w-[31px] items-center justify-center rounded-md hover:bg-[var(--bg-elev-2)] active:bg-[var(--pressed)] active:transition-none hover:text-[var(--text-primary)]";

export function LaserRulerRailButtons() {
  const { isActive } = useViewerActiveState();
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [rulerEnabled, setRulerEnabled] = useState(false);
  const suiteMatch = useWebFeatureOn("suite-match");
  const [localLaserOn, setLocalLaserOn] = useState(false);
  const sharedLaserOn = useLaserOn();
  const laserOn = suiteMatch ? sharedLaserOn : localLaserOn;
  const setLaserOn = suiteMatch ? setSharedLaserOn : setLocalLaserOn;
  const wasActiveRef = useRef(isActive);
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
  }, [laserOn, setLaserOn]);

  // Leaving the drawing (another tab) puts both away.
  useEffect(() => {
    if (suiteMatch) return;
    if (isActive) return;
    queueMicrotask(() => setLocalLaserOn(false));
  }, [isActive, suiteMatch]);
  // suite-match: the switch is shared, so only this drawing going from shown
  // to hidden puts it down (a cached drawing that mounts hidden leaves it).
  useEffect(() => {
    const was = wasActiveRef.current;
    wasActiveRef.current = isActive;
    if (!suiteMatch || isActive || !was) return;
    queueMicrotask(() => setSharedLaserOn(false));
  }, [isActive, suiteMatch]);
  useEffect(() => () => setRulerOn(false), []);
  useEffect(() => {
    if (!suiteMatch) return;
    return () => setSharedLaserOn(false);
  }, [suiteMatch]);

  if (!laserEnabled && !rulerEnabled) return null;
  // suite-match: the switches sit in the tool bar; only the layers stay here.
  const showSwitches = !suiteMatch;

  return (
    <div ref={rootRef} data-rail-extra className="contents">
      {laserEnabled && showSwitches ? (
        <button
          type="button"
          data-testid="laser-pointer-toggle"
          aria-label="Laser pointer"
          aria-pressed={laserOn}
          title={laserOn ? "Put the laser down (Esc)" : "Laser pointer"}
          onClick={() => setLocalLaserOn((on) => !on)}
          className={`${BUTTON} ${laserOn ? "text-[var(--laser-color)]" : "text-[var(--text-secondary)]"}`}
          style={laserOn ? ({ "--laser-color": LASER_COLOR } as CSSProperties) : undefined}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" fill={laserOn ? "currentColor" : "none"} />
            <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
          </svg>
        </button>
      ) : null}
      {rulerEnabled && showSwitches ? (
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
