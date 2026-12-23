// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readMarkSnapping } from "@/components/viewer/selection/mark-snapping";
import { snapDrawnPoint } from "@/components/viewer/stroke-layer/draw-snap";
import { snapRotationDegrees } from "@/components/viewer/selection/rotation";
import { AnnotationsSection } from "./settings-annotations-section";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const PAGE = { width: 1000, height: 1000 };
const draw = (shiftKey: boolean, plan: Parameters<typeof snapDrawnPoint>[0]["plan"] = null) =>
  snapDrawnPoint({
    anchor: { xPct: 0.1, yPct: 0.1 }, point: { xPct: 0.5, yPct: 0.2 },
    event: { shiftKey, altKey: false }, page: PAGE, unitsPerScreenPx: 1, marks: [], plan, enabled: true,
  });

it("turns snapping off with the viewer's own switch", () => {
  render(<AnnotationsSection />);
  const row = screen.getByRole("switch", { name: "Snapping" });
  expect(row.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(row);
  expect(row.getAttribute("aria-checked")).toBe("false");
  expect(readMarkSnapping()).toBe(false);
});

it("stops drawn points landing on the plan's lines", () => {
  let asked = 0;
  const plan = { query: () => { asked += 1; return null; } } as unknown as Parameters<typeof draw>[1];
  render(<AnnotationsSection />);
  draw(false, plan);
  expect(asked).toBeGreaterThan(0);
  asked = 0;
  fireEvent.click(screen.getByRole("switch", { name: "Snap to the drawing" }));
  draw(false, plan);
  expect(asked).toBe(0);
});

it("changes the step Shift holds a line and a turn to", () => {
  render(<AnnotationsSection />);
  const angle = () => {
    const { point } = draw(true);
    return Math.round((Math.atan2(point.yPct - 0.1, point.xPct - 0.1) * 180) / Math.PI);
  };
  expect(angle()).toBe(15);
  expect(snapRotationDegrees(50, true)).toBe(45);
  fireEvent.click(screen.getByRole("radio", { name: "90°" }));
  expect(screen.getByRole("radio", { name: "90°" }).getAttribute("aria-checked")).toBe("true");
  expect(angle()).toBe(0);
  expect(snapRotationDegrees(50, true)).toBe(90);
});
