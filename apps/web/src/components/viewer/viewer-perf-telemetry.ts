"use client";

type ViewerPerfEventType = "zoom" | "scroll" | "pdf-fidelity";

type ViewerPerfEvent = {
  type: ViewerPerfEventType;
  ts: string;
  atMs: number;
  payload: Record<string, unknown>;
};

type ViewerPerfState = {
  version: 1;
  updatedAt: string | null;
  latest: {
    zoom: Record<string, unknown> | null;
    scroll: Record<string, unknown> | null;
    pdfFidelityByPage: Record<string, Record<string, unknown>>;
  };
  events: ViewerPerfEvent[];
};

type ViewerPerfWindow = Window & {
  __walkthroughPdfPerf?: ViewerPerfState;
  __walkthroughEmbedPdfPerf?: unknown;
};

const MAX_EVENTS = 400;

function emptyState(): ViewerPerfState {
  return {
    version: 1,
    updatedAt: null,
    latest: {
      zoom: null,
      scroll: null,
      pdfFidelityByPage: {},
    },
    events: [],
  };
}

function getState(): ViewerPerfState | null {
  if (typeof window === "undefined") return null;
  const perfWindow = window as ViewerPerfWindow;
  perfWindow.__walkthroughPdfPerf ??= emptyState();
  return perfWindow.__walkthroughPdfPerf;
}

export function recordViewerPerfEvent(
  type: ViewerPerfEventType,
  payload: Record<string, unknown>,
) {
  const state = getState();
  if (!state) return;

  const event: ViewerPerfEvent = {
    type,
    ts: new Date().toISOString(),
    atMs: Math.round(performance.now() * 10) / 10,
    payload,
  };
  state.updatedAt = event.ts;
  state.events.push(event);
  if (state.events.length > MAX_EVENTS) {
    state.events.splice(0, state.events.length - MAX_EVENTS);
  }

  if (type === "zoom") state.latest.zoom = payload;
  if (type === "scroll") state.latest.scroll = payload;
  if (type === "pdf-fidelity") {
    const pageKey = String(payload.pageKey ?? "unknown");
    state.latest.pdfFidelityByPage[pageKey] = payload;
  }

  if (localStorage.getItem("walkthrough.debug.viewerPerf") === "1") {
    console.info(`[viewer:perf:${type}]`, payload);
  }
}

export function getViewerPerfSnapshot() {
  const state = getState();
  if (!state) return null;
  return {
    ...state,
    latest: {
      ...state.latest,
      pdfFidelityByPage: { ...state.latest.pdfFidelityByPage },
    },
    events: [...state.events],
  };
}
