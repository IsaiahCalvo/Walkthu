import { describe, expect, it } from "vitest";
import {toSurveyZoom} from "./viewer-zoom-units";
import { viewerMinimumScale,viewerMaximumScale } from "./viewer-scale-limits";

describe("whole-document minimum zoom", () => {
  it("keeps the source 4000 percent upper limit in PDF point units",()=>{
    expect(toSurveyZoom(viewerMaximumScale())).toBe(40);
  });
  it("fits actual mixed-page gaps and borders instead of reconstructing them", () => {
    const viewport = { clientWidth: 1344, clientHeight: 951 };
    const natural = { w: 1056, h: 6744 };
    const scale = viewerMinimumScale(viewport, natural);
    expect(natural.h * scale).toBeLessThan(viewport.clientHeight);
    expect(natural.w * scale).toBeLessThan(viewport.clientWidth);
    expect(scale).toBeCloseTo(951 / (6744 + 128/3));
  });

  it("also fits a wide image and retains Survey's absolute lower bound", () => {
    expect(viewerMinimumScale({ clientWidth: 800, clientHeight: 600 }, { w: 4000, h: 1000 })).toBe(0.2);
    expect(viewerMinimumScale({ clientWidth: 800, clientHeight: 600 }, { w: 0, h: 0 })).toBeCloseTo(0.0075);
  });
});
