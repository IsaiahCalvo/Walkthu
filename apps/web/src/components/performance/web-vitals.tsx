"use client";

import { useReportWebVitals } from "next/web-vitals";
import { recordBrowserMetric } from "@/lib/performance/browser-metrics";

export function WebVitals() {
  useReportWebVitals((metric) => {
    recordBrowserMetric({
      name: `web-vital.${metric.name.toLowerCase()}`,
      value: metric.value,
      unit: "ms",
      detail: {
        id: metric.id,
        label: metric.label,
        rating: metric.rating,
      },
    });
  });

  return null;
}
