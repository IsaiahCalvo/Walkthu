// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as phoneLayout from "@/lib/phone-layout";
import { readMarkSnapping } from "@/components/viewer/selection/mark-snapping";
import { snapDrawnPoint } from "@/components/viewer/stroke-layer/draw-snap";
import { snapRotationDegrees } from "@/components/viewer/selection/rotation";
import { MeasureScaleDialog } from "@/components/viewer/stroke-layer/measure-scale-dialog";
import { huggedTextBoxSizePx } from "@/components/viewer/stroke-layer/text-box-layout";
import { readTextboxAutoFit } from "@/vendor/survey-viewer/src/utils/annotationPreferences.js";
import { NewDocumentPicker } from "./new-document-picker";
import { openSettings, settingRow } from "@/test/open-settings";

const save = vi.hoisted(() => vi.fn(async () => ({ ok: false, reason: "No." })));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/actions/account-actions", () => ({ updateAccountSettingsAction: save }));
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const PAGE = { width: 1000, height: 1000 };
const draw = (shiftKey: boolean, plan: Parameters<typeof snapDrawnPoint>[0]["plan"] = null) =>
  snapDrawnPoint({
    anchor: { xPct: 0.1, yPct: 0.1 }, point: { xPct: 0.5, yPct: 0.2 },
    event: { shiftKey, altKey: false }, page: PAGE, unitsPerScreenPx: 1, marks: [], plan, enabled: true,
  });

it("turns snapping off with the viewer's own switch", () => {
  openSettings("annotations");
  const row = screen.getByRole("switch", { name: "Snapping" });
  expect(row.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(row);
  expect(row.getAttribute("aria-checked")).toBe("false");
  expect(readMarkSnapping()).toBe(false);
});

it("stops drawn points landing on the plan's lines", () => {
  let asked = 0;
  const plan = { query: () => { asked += 1; return null; } } as unknown as Parameters<typeof draw>[1];
  openSettings("annotations");
  draw(false, plan);
  expect(asked).toBeGreaterThan(0);
  asked = 0;
  fireEvent.click(screen.getByRole("switch", { name: "Snap to the drawing" }));
  draw(false, plan);
  expect(asked).toBe(0);
});

it("changes the step Shift holds a line and a turn to", () => {
  openSettings("annotations");
  const angle = () => {
    const { point } = draw(true);
    return Math.round((Math.atan2(point.yPct - 0.1, point.xPct - 0.1) * 180) / Math.PI);
  };
  expect(angle()).toBe(15);
  expect(snapRotationDegrees(50, true)).toBe(45);
  fireEvent.click(screen.getByRole("radio", { name: "90 degrees" }));
  expect(screen.getByRole("radio", { name: "90 degrees" }).getAttribute("aria-checked")).toBe("true");
  expect(angle()).toBe(0);
  expect(snapRotationDegrees(50, true)).toBe(90);
});

it("starts Set page scale and a new blank document in the units picked", () => {
  openSettings("general");
  expect(screen.getByRole("radio", { name: "Imperial" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: "Metric" }));
  cleanup();
  render(<MeasureScaleDialog pageNumber={1} pageCount={1} lengthPt={null} currentScale={null} onApply={() => {}} onCalibrate={() => {}} onCancel={() => {}} />);
  expect(screen.getByRole("radio", { name: "1:100" }).getAttribute("aria-checked")).toBe("true");
  cleanup();
  render(<NewDocumentPicker onFile={() => {}} onClose={() => {}} onSignIn={() => {}} />);
  expect(screen.getByRole("button", { name: /^Page size/, hidden: true }).textContent).toContain("A4");
});

it("keeps a text box at the size drawn once Fit text boxes to their text is off", () => {
  openSettings("annotations");
  const row = screen.getByRole("switch", { name: "Fit text boxes to their text" });
  expect(row.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(row);
  expect(readTextboxAutoFit()).toBe(false);
  expect(settingRow("text-fit").textContent).toContain("A box keeps the size you draw.");
  const drawn = { pageWidth: 800, pageHeight: 1000, fontSizePx: 16, value: "Hi", kind: "text" as const, widthPx: 300, heightPx: 200 };
  expect(huggedTextBoxSizePx({ ...drawn, keepSize: true })).toEqual({ width: 300, height: 200 });
  expect(huggedTextBoxSizePx(drawn).width).toBeLessThan(100);
  // It still grows when the words need more room.
  const long = huggedTextBoxSizePx({ ...drawn, value: "line\n".repeat(30), keepSize: true });
  expect(long.width).toBe(300);
  expect(long.height).toBeGreaterThan(200);
});

it.each([[true, false], [false, true]])("speaks of Shift and Alt only where there are keys (phone: %s)", (phone, keys) => {
  vi.spyOn(phoneLayout, "usePhoneLayout").mockReturnValue(phone);
  openSettings("annotations");
  expect(/Shift|Alt/.test(document.body.textContent ?? "")).toBe(keys);
  expect(Boolean(settingRow("shift-angle"))).toBe(keys);
  cleanup();
  openSettings("general");
  expect(Boolean(settingRow("shortcuts"))).toBe(keys);
});

it("keeps the Node settings here: a Node is a kind of annotation", async () => {
  openSettings("annotations");
  expect(screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual(["Drawing", "Pen and touch", "Text", "Nodes"]);
  const picks = within(settingRow("node-categories"));
  expect(picks.getAllByRole("radio").map((one) => one.textContent)).toEqual(["5", "6", "8", "10"]);
  await act(async () => fireEvent.click(picks.getByRole("radio", { name: "8" })));
  expect(save).toHaveBeenCalledWith({ preferences: { nodeToolbarVisibleCount: 8 } });
});
