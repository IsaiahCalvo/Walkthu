import { NextResponse } from "next/server";

type Now = () => number;

export type ServerTiming = {
  addMetric: (name: string, durationMs: number) => void;
  measure: <T>(name: string, fn: () => Promise<T>) => Promise<T>;
  measureSync: <T>(name: string, fn: () => T) => T;
  toHeader: () => string;
};

const SERVER_TIMING_TOKEN_RE = /[^!#$%&'*+\-.^_`|~0-9A-Za-z]/g;

function defaultNow() {
  return globalThis.performance?.now() ?? Date.now();
}

function sanitizeToken(name: string) {
  return name.trim().replace(SERVER_TIMING_TOKEN_RE, "-") || "metric";
}

function formatDuration(durationMs: number) {
  return Math.max(0, durationMs).toFixed(1);
}

export function createServerTiming(now: Now = defaultNow): ServerTiming {
  const metrics: Array<{ name: string; durationMs: number }> = [];

  function addMetric(name: string, durationMs: number) {
    metrics.push({ name: sanitizeToken(name), durationMs });
  }

  return {
    addMetric,
    async measure(name, fn) {
      const start = now();
      try {
        return await fn();
      } finally {
        addMetric(name, now() - start);
      }
    },
    measureSync(name, fn) {
      const start = now();
      try {
        return fn();
      } finally {
        addMetric(name, now() - start);
      }
    },
    toHeader() {
      return metrics
        .map((metric) => `${metric.name};dur=${formatDuration(metric.durationMs)}`)
        .join(", ");
    },
  };
}

export function withServerTiming<T extends Response>(
  response: T,
  timing: ServerTiming,
): T {
  const header = timing.toHeader();
  if (header) response.headers.set("Server-Timing", header);
  return response;
}

export function jsonWithServerTiming<T>(
  body: T,
  timing: ServerTiming,
  init?: ResponseInit,
) {
  return withServerTiming(NextResponse.json(body, init), timing);
}
