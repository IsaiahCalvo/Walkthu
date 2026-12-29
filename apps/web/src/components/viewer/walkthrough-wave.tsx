"use client";

import { useEffect, useRef } from "react";
import { readMicLevel, type MicLevel } from "./mic-level";

// Siri-style multi-wave indicator. Three overlaid sine waves of slightly
// different frequencies produce an organic, breathing curve. Amplitude is
// driven by an underdamped spring on the smoothed mic energy — the spring
// gives a satisfying snap-and-settle bounce when you start/stop talking
// instead of the listless lag of a critically-damped lerp.
//
// Used in two places:
//  - top-bar Start/Pause/Stop walkthrough indicator (small)
//  - per-pin recording slide in the audio carousel (full carousel width)
//
// Width/height are configurable so the same component covers both layouts.
export function WalkthroughWave({
  level,
  paused,
  width = 92,
  height = 24,
  samples = 64,
}: {
  level: MicLevel;
  paused: boolean;
  width?: number;
  height?: number;
  samples?: number;
}) {
  const path0Ref = useRef<SVGPathElement>(null);
  const path1Ref = useRef<SVGPathElement>(null);
  const path2Ref = useRef<SVGPathElement>(null);
  const phaseRef = useRef(0);
  const displayedRef = useRef(0);
  const velocityRef = useRef(0);
  const lastTickRef = useRef<number>(0);
  // Refs let the rAF loop read the latest target without resubscribing.
  const levelRef = useRef(level);
  const pausedRef = useRef(paused);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    let raf = 0;
    lastTickRef.current = performance.now();

    const configs = [
      { freq: 1.6, ampMul: 1.0, phaseOff: 0, ref: path0Ref },
      { freq: 2.2, ampMul: 0.7, phaseOff: 0.9, ref: path1Ref },
      { freq: 3.1, ampMul: 0.45, phaseOff: 1.7, ref: path2Ref },
    ];

    // Spring tuning — picked for a quick attack with a small overshoot
    // ("bounce") on speech onset, settling within ~250ms. Damping ratio ≈ 0.5
    // (underdamped) gives the alive feel without ringing.
    const STIFFNESS = 520;
    const DAMPING = 22;
    const LEVEL_GAIN = 2.4;

    function tick(now: number) {
      const dt = Math.min(0.05, (now - lastTickRef.current) / 1000);
      lastTickRef.current = now;

      const rawTarget = pausedRef.current ? 0 : readMicLevel(levelRef.current) * LEVEL_GAIN;
      const target = Math.min(1, Math.max(0, rawTarget));
      const force = -STIFFNESS * (displayedRef.current - target);
      const dampingForce = -DAMPING * velocityRef.current;
      velocityRef.current += (force + dampingForce) * dt;
      displayedRef.current += velocityRef.current * dt;
      if (displayedRef.current < 0) {
        displayedRef.current = 0;
        if (velocityRef.current < 0) velocityRef.current = 0;
      }
      const amp = Math.min(1.05, displayedRef.current);

      // Slow phase drift drives the visual undulation even when silent.
      phaseRef.current += dt * 1.3;
      const phase = phaseRef.current;

      const baselineY = height / 2;
      const baseAmp = 1.4 + amp * (height / 2 - 2.4);

      for (const cfg of configs) {
        const el = cfg.ref.current;
        if (!el) continue;
        let d = "";
        for (let s = 0; s <= samples; s++) {
          const t = s / samples;
          // Edge-pinching envelope so the wave terminates quietly at both
          // ends — the mark of a polished Siri-style indicator.
          const envelope = Math.sin(Math.PI * t);
          const x = t * width;
          const y =
            baselineY +
            envelope *
              baseAmp *
              cfg.ampMul *
              Math.sin(t * cfg.freq * 2 * Math.PI + phase + cfg.phaseOff);
          d += s === 0
            ? `M ${x.toFixed(2)} ${y.toFixed(2)}`
            : ` L ${x.toFixed(2)} ${y.toFixed(2)}`;
        }
        el.setAttribute("d", d);
      }

      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [width, height, samples]);

  return (
    <svg
      aria-hidden="true"
      // width="100%" lets the SVG scale horizontally to fill whatever
      // container it's placed in (top bar = fixed 92px, carousel = flex-1).
      // The numeric `width` prop drives the viewBox / path math so the
      // wave's vertical proportions stay correct; the SVG renderer scales
      // the path horizontally to match the container.
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`block transition-opacity duration-[var(--motion-state)] ease-[var(--ease-state)] ${
        paused ? "opacity-50" : "opacity-100"
      }`}
    >
      <path
        ref={path0Ref}
        stroke="var(--accent)"
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
        opacity={0.95}
      />
      <path
        ref={path1Ref}
        stroke="var(--accent)"
        strokeWidth={1.4}
        strokeLinecap="round"
        fill="none"
        opacity={0.6}
      />
      <path
        ref={path2Ref}
        stroke="var(--accent)"
        strokeWidth={1.2}
        strokeLinecap="round"
        fill="none"
        opacity={0.35}
      />
    </svg>
  );
}
