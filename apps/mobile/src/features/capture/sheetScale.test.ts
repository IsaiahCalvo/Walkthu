import { describe, expect, it, vi } from "vitest";
import { fractionOfStops, stopAt } from "./sheetScale";

vi.mock("react-native", () => ({}));
vi.mock("react-native-svg", () => ({}));
vi.mock("@/components/ui", () => ({}));
vi.mock("@/components/SurveyIcon", () => ({}));
vi.mock("@/appearance", () => ({ makeStyles: () => () => ({}), useTheme: () => ({}) }));
vi.mock("@/theme", () => ({ fonts: {} }));
vi.mock("./PlanControls", () => ({}));
vi.mock("./ColorSheet", () => ({}));
vi.mock("./SheetControls", () => ({}));

describe("Survey's scale slider", () => {
  const stops = [1, 2, 4, 8];
  it("puts each preset one equal step along the track", () => {
    expect(stops.map(stop => fractionOfStops(stops, stop))).toEqual([0, 1 / 3, 2 / 3, 1]);
  });
  it("places a typed value between two presets, and clamps outside them", () => {
    expect(fractionOfStops(stops, 3)).toBeCloseTo(0.5);
    expect(fractionOfStops(stops, 0.5)).toBe(0);
    expect(fractionOfStops(stops, 40)).toBe(1);
    expect(fractionOfStops([4], 4)).toBeNull();
  });
  it("snaps a drag to the nearest preset", () => {
    expect(stopAt(stops, 0)).toBe(1);
    expect(stopAt(stops, 0.4)).toBe(2);
    expect(stopAt(stops, 0.9)).toBe(8);
    expect(stopAt([8, 1, 4, 2, 2], 0.5)).toBe(4);
  });
});

describe("the settings sheet's colour channels", async () => {
  const { channelColor, channelOpacity, withChannelColor, withChannelOpacity } = await import("./ToolSettingsSheet");
  const paint = { color: "#ff0000", widthPx: 3, opacity: 0.8 };
  it("reads a callout's border as its words' colour until it has its own", () => {
    expect(channelColor("callout", paint, "stroke")).toBe("#ff0000");
    expect(channelColor("callout", withChannelColor("callout", paint, "stroke", "#0000ff"), "stroke")).toBe("#0000ff");
    expect(withChannelColor("callout", paint, "stroke", "#0000ff").color).toBe("#ff0000");
    expect(withChannelColor("callout", paint, "text", "#0000ff").color).toBe("#0000ff");
  });
  it("shows a new fill at full strength and clears it with None", () => {
    const filled = withChannelColor("rectangle", paint, "fill", "#22c55e");
    expect(filled).toMatchObject({ fillColor: "#22c55e", fillOpacity: 1 });
    expect(channelOpacity("rectangle", withChannelOpacity(filled, "fill", 0.3), "fill")).toBe(0.3);
    expect(withChannelColor("rectangle", filled, "fill", null)).toEqual(paint);
    expect(channelOpacity("rectangle", paint, "fill")).toBeUndefined();
  });
  it("gives words no opacity, and a line its own", () => {
    expect(channelOpacity("text", paint, "stroke")).toBeUndefined();
    expect(channelOpacity("callout", paint, "text")).toBeUndefined();
    expect(channelOpacity("pen", withChannelOpacity(paint, "stroke", 0.5), "stroke")).toBe(0.5);
  });
  it("gives a text box a frame of its own: no border until picked, None takes it off, its words keep their colour", () => {
    const words = { color: "#111111", widthPx: 0 };
    expect(channelColor("text", words, "stroke")).toBeNull();
    const framed = withChannelColor("text", words, "stroke", "#0000ff");
    expect(framed).toEqual({ color: "#111111", widthPx: 0, borderColor: "#0000ff" });
    expect(channelColor("text", framed, "stroke")).toBe("#0000ff");
    expect(withChannelColor("text", framed, "stroke", null)).toEqual(words);
    // The web keeps no opacity on a text box's fill either.
    expect(channelOpacity("text", withChannelColor("text", words, "fill", "#ffff00"), "fill")).toBeUndefined();
  });
  it("never offers a text box frame under the server's one pixel", async () => {
    const { pixels, widthSteps } = await import("./toolPaint");
    expect(Math.min(...widthSteps("text").map(pixels))).toBeGreaterThanOrEqual(1);
    expect(Math.min(...widthSteps("callout").map(pixels))).toBeGreaterThanOrEqual(1);
  });
});
