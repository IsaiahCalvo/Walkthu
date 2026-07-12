"use client";

export type BrowserMetricDetail = Record<
  string,
  string | number | boolean | null | undefined
>;

export type BrowserMetric = {
  name: string;
  value: number;
  unit: "ms" | "count";
  at: number;
  path: string;
  detail?: BrowserMetricDetail;
};

declare global {
  interface Window {
    __walkthroughPerfMetrics?: BrowserMetric[];
  }
}

const MAX_BUFFERED_METRICS = 200;
const MARK_PREFIX = "walkthrough";

function canUseBrowserPerformance() {
  return typeof window !== "undefined" && typeof performance !== "undefined";
}

function perfLogsEnabled() {
  return process.env.NEXT_PUBLIC_WALKTHROUGH_PERF_LOGS === "1";
}

function metricPath() {
  return typeof window === "undefined" ? "" : window.location.pathname;
}

export function recordBrowserMetric({
  name,
  value,
  unit,
  detail,
}: Pick<BrowserMetric, "name" | "value" | "unit" | "detail">) {
  if (!canUseBrowserPerformance()) return null;

  const metric: BrowserMetric = {
    name,
    value,
    unit,
    at: performance.now(),
    path: metricPath(),
    detail,
  };

  const buffer = window.__walkthroughPerfMetrics ?? [];
  buffer.push(metric);
  if (buffer.length > MAX_BUFFERED_METRICS) {
    buffer.splice(0, buffer.length - MAX_BUFFERED_METRICS);
  }
  window.__walkthroughPerfMetrics = buffer;
  window.dispatchEvent(
    new CustomEvent("walkthrough.perf.metric", { detail: metric }),
  );
  if (perfLogsEnabled()) console.log("[walkthrough:perf]", metric);
  return metric;
}

export function markBrowserMetricStart(name: string, key: string) {
  if (!canUseBrowserPerformance()) return;
  const startMark = startMarkName(name, key);
  performance.clearMarks(startMark);
  performance.mark(startMark);
}

export function recordBrowserMetricEnd(
  name: string,
  key: string,
  detail?: BrowserMetricDetail,
) {
  if (!canUseBrowserPerformance()) return null;

  const startMark = startMarkName(name, key);
  if (performance.getEntriesByName(startMark).length === 0) return null;

  const endMark = `${startMark}:end`;
  const measureName = `${MARK_PREFIX}:${name}:${key}`;
  performance.mark(endMark);
  performance.measure(measureName, startMark, endMark);
  const measure = performance.getEntriesByName(measureName).at(-1);
  performance.clearMarks(startMark);
  performance.clearMarks(endMark);
  performance.clearMeasures(measureName);
  if (!measure) return null;

  return recordBrowserMetric({
    name,
    value: measure.duration,
    unit: "ms",
    detail: { ...detail, key },
  });
}

function startMarkName(name: string, key: string) {
  return `${MARK_PREFIX}:${name}:${key}:start`;
}
