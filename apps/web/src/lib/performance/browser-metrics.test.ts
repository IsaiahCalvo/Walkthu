// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  markBrowserMetricStart,
  recordBrowserMetric,
  recordBrowserMetricEnd,
} from "./browser-metrics";

describe("browser metrics", () => {
  beforeEach(() => {
    window.__walkthroughPerfMetrics = [];
    performance.clearMarks();
    performance.clearMeasures();
  });

  it("buffers recorded metrics for regression tests", () => {
    recordBrowserMetric({
      name: "web-vital.lcp",
      value: 123,
      unit: "ms",
      detail: { rating: "good" },
    });

    expect(window.__walkthroughPerfMetrics).toHaveLength(1);
    expect(window.__walkthroughPerfMetrics?.[0]).toMatchObject({
      name: "web-vital.lcp",
      value: 123,
      unit: "ms",
      detail: { rating: "good" },
    });
  });

  it("records elapsed time between named marks", () => {
    markBrowserMetricStart("tab.switch", "home");
    const metric = recordBrowserMetricEnd("tab.switch", "home", {
      targetKind: "home",
    });

    expect(metric).toMatchObject({
      name: "tab.switch",
      unit: "ms",
      detail: { key: "home", targetKind: "home" },
    });
    expect(metric?.value).toBeGreaterThanOrEqual(0);
  });

  it("replaces stale starts for repeated metric keys", () => {
    markBrowserMetricStart("tab.switch", "home");
    markBrowserMetricStart("tab.switch", "home");

    expect(
      performance.getEntriesByName("walkthrough:tab.switch:home:start"),
    ).toHaveLength(1);
  });
});
