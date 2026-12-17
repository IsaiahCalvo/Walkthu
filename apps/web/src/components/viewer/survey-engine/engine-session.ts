"use client";

// The view a walk reopens with under Survey's page engine (KAL-953): its
// page, its zoom (Survey's %, 100% = 1 px per point) and its fit, kept for
// the tab like the react-pdf viewer's session (viewer-session.ts). The tool
// and page also go into that session, so switching the flag keeps them; the
// engine's zoom never does (the two engines' zooms are not the same number).

import { useEffect, useState } from "react";
import { MAX_SCALE, MIN_SCALE } from "../viewer-transform";
import type { ToolId } from "../viewer-toolbar";
import { isZoomMode, readViewerSession, writeViewerSession } from "../viewer-session";
import type { ZoomMode } from "../zoom-controls-model";

const PREFIX = "walkthrough.engineSession.v1:";
const WRITE_DELAY_MS = 250;

export type EngineSession = {
  activePageKey: string | null;
  zoomPct: number | null;
  zoomMode: ZoomMode;
};

export function readEngineSession(walkthroughId: string): EngineSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(PREFIX + walkthroughId) ?? "null") as unknown;
    if (!raw || typeof raw !== "object") return null;
    const value = raw as Record<string, unknown>;
    return {
      activePageKey: typeof value.activePageKey === "string" ? value.activePageKey : null,
      zoomPct: typeof value.zoomPct === "number" && Number.isFinite(value.zoomPct) && value.zoomPct > 0 ? value.zoomPct : null,
      zoomMode: isZoomMode(value.zoomMode) ? value.zoomMode : "fit-page",
    };
  } catch {
    return null;
  }
}

export function writeEngineSession(walkthroughId: string, session: EngineSession) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(PREFIX + walkthroughId, JSON.stringify(session));
  } catch {
    // A cache only; private mode or a full quota must not break viewing.
  }
}

export function useInitialEngineSession(walkthroughId: string): EngineSession | null {
  const [initial] = useState<EngineSession | null>(() => readEngineSession(walkthroughId));
  return initial;
}

export function usePersistEngineSession(
  walkthroughId: string,
  {
    activeTool,
    zoomMode,
    activePageKey,
    zoomPct,
  }: { activeTool: ToolId; zoomMode: ZoomMode; activePageKey: string | null; zoomPct: number },
) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      writeEngineSession(walkthroughId, { activePageKey, zoomPct, zoomMode });
      const shared = readViewerSession(walkthroughId, { min: MIN_SCALE, max: MAX_SCALE }) ?? {};
      writeViewerSession(walkthroughId, { ...shared, activeTool, activePageKey });
    }, WRITE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [activePageKey, activeTool, walkthroughId, zoomMode, zoomPct]);
}
