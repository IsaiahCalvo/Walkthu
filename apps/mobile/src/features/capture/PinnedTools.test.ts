import { expect, it, vi } from "vitest";
import { preset, samePin, validPin } from "./PinnedTools";
import { eraserRadii } from "./marks";
import { paintFor, pixels, widthSteps } from "./toolPaint";

vi.mock("react-native", () => ({}));
vi.mock("@/appearance", () => ({}));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {} }));
vi.mock("@/components/toastStore", () => ({ toast: { error: vi.fn() } }));

it.each(["pen", "highlighter", "line", "arrow", "polyline", "rectangle", "ellipse", "cloud", "polygon", "text", "callout"] as const)(
  "round trips the %s preset and supported widths", tool => {
    const pin = preset(tool, {}, 12);
    const received = JSON.parse(JSON.stringify(pin));
    expect(validPin(received)).toBe(true);
    expect(samePin(pin, received)).toBe(true);
    for (const width of widthSteps(tool)) {
      expect(validPin({ tool, paint: { ...paintFor(tool, {}), widthPx: pixels(width) } })).toBe(true);
    }
  });

it("compares effective style and tool identity independently of object order", () => {
  const first = preset("rectangle", {}, 12);
  expect(samePin(first, { tool: "rectangle", paint: { opacity: 1, color: "#FF0000", widthPx: 2.667, lineStyle: "solid" } })).toBe(true);
  expect(samePin(first, preset("ellipse", {}, 12))).toBe(false);
  expect(samePin(preset("eraser", {}, 6), preset("eraser", {}, 24))).toBe(false);
});

it.each([
  ["pen", { widthPx: 0 }], ["pen", { opacity: 0 }], ["pen", { color: ["#ff0000"] }],
  ["highlighter", { opacity: NaN }], ["callout", { widthPx: .667 }], ["text", { fontSizePx: 5 }],
  ["text", { fontSizePx: 201 }], ["rectangle", { fillColor: false }], ["ellipse", { fillOpacity: -1 }],
  ["polygon", { lineStyle: "broken" }], ["arrow", { fillColor: "#ff0000" }], ["cloud", { lineStyle: "solid" }],
] as const)("rejects corrupt %s settings %j", (tool, invalid) => {
  expect(validPin({ tool, paint: { ...paintFor(tool, {}), ...invalid } })).toBe(false);
});

it("round trips all Survey eraser stops and old Walkthru choices", () => {
  expect(eraserRadii.map(radius => radius * 2)).toEqual([1, 4, 8, 12, 16, 20, 24, 32, 48, 64, 80, 100]);
  for (const radius of eraserRadii) {
    const pin = preset("eraser", {}, radius);
    expect(validPin(JSON.parse(JSON.stringify(pin)))).toBe(true);
  }
  for (const radius of [0, 7, -2, "10", Infinity, NaN]) expect(validPin({ tool: "eraser", radius })).toBe(false);
});
