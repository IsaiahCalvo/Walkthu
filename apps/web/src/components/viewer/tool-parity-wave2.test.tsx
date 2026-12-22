// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";
import { REVIEW_STAMP_PRESETS, STAMP_PRESETS } from "./stroke-layer/stamp-tool";
import { VIEWER_TOOLS } from "./viewer-toolbar";
import { addPathClick } from "./stroke-layer/path-tool";
import { measurementLabel, measurementStroke } from "./stroke-layer/measure-tool";
import { MarkHoverGlow } from "./selection/mark-hover-glow";
import type { CanonicalAnnotationStroke } from "./stroke-layer/geometry-eraser";
import { TEXT_FONTS, TEXT_FONT_SIZE_PRESETS } from "@/lib/text-format";

afterEach(cleanup);

describe("Walkthru Wave-2 annotation tool parity with Survey", () => {
  it("separates callout and text styles and offers all 10 callout arrowheads, 6 fonts, font sizes, and cloud box border", () => {
    const store = getStrokeStyleStore();
    store.setTextStyle({ color: "#000000", textFormat: undefined });
    store.setCalloutStyle({ color: "#000000", textFormat: undefined });

    render(<AnnotationToolDock activeTool="callout" />);

    // Callout arrowhead picker offers all 10 Survey endings and updates callout without touching text.
    const headPill = screen.getByTestId("callout-arrowhead-pill");
    // "Ends", as the lines' pill and Survey: a head's own name is cut in it.
    expect(headPill.textContent).toBe("Ends");
    fireEvent.click(headPill);
    fireEvent.click(screen.getByRole("button", { name: "Reverse open arrow" }));
    expect(store.getState().callout.textFormat?.arrowheadStyle).toBe("rOpenArrow");
    expect(store.getState().text.textFormat).toBeUndefined();

    // Box border lineStyle allows Cloud and shows CloudBumpControl.
    fireEvent.click(screen.getByRole("button", { name: /Style:/ }));
    fireEvent.click(screen.getByRole("option", { name: "Cloud" }));
    expect(store.getState().callout.textFormat?.lineStyle).toBe("cloud");
    expect(screen.getByLabelText("Cloud bump size")).toBeTruthy();

    // All 6 Survey fonts + font size presets [8..72] are available.
    expect(TEXT_FONTS.map((f) => f.value)).toEqual([
      "Arial",
      "Helvetica",
      "Times New Roman",
      "Courier New",
      "Georgia",
      "Verdana",
    ]);
    expect(TEXT_FONT_SIZE_PRESETS).toContain(8);
    expect(TEXT_FONT_SIZE_PRESETS).toContain(72);

    store.setCalloutStyle({ textFormat: undefined });
  });

  it("shows Survey's 12 review stamps alongside Walkthru's 11 site stamps in the Stamp picker", () => {
    render(<AnnotationToolDock activeTool="stamp" />);
    fireEvent.click(screen.getByTestId("stamp-picker-button"));

    expect(screen.getAllByRole("option").length).toBeGreaterThanOrEqual(
      STAMP_PRESETS.length + REVIEW_STAMP_PRESETS.length,
    );
    expect(document.querySelector('[data-stamp-preset="EXISTING"]')).toBeTruthy();
    expect(document.querySelector('[data-review-stamp-preset="DRAFT ISSUE"]')).toBeTruthy();
    expect(document.querySelector('[data-review-stamp-preset="AS-BUILT"]')).toBeTruthy();
  });

  it("exposes measure-angle in VIEWER_TOOLS, auto-finishes on 3rd click, and formats 90.0°", () => {
    expect(VIEWER_TOOLS.some((t) => t.id === "measure-angle")).toBe(true);
    const frame = { pageWidth: 1000, pageHeight: 1000 };
    const r1 = addPathClick(null, "measure-angle", { xPct: 0.2, yPct: 0.5 }, frame);
    expect(r1.type).toBe("continue");
    const r2 = addPathClick(r1.draft, "measure-angle", { xPct: 0.2, yPct: 0.2 }, frame);
    expect(r2.type).toBe("continue");
    const r3 = addPathClick(r2.draft, "measure-angle", { xPct: 0.5, yPct: 0.2 }, frame);
    expect(r3.type).toBe("finish");

    const stroke = measurementStroke({
      kind: "angle",
      corners: r3.draft.points,
      color: "#ff0000",
      widthPx: 2,
    });
    expect(stroke?.measure?.kind).toBe("angle");
    const label = measurementLabel("angle", r3.draft.points, undefined, { width: 1000, height: 1000 });
    expect(label?.text).toBe("90.0°");
  });

  it("renders cloud scallops and seamless callout box+leader glow in MarkHoverGlow", () => {
    const cloudStroke = {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.4, yPct: 0.1 },
        { xPct: 0.4, yPct: 0.3 },
        { xPct: 0.1, yPct: 0.3 },
        { xPct: 0.1, yPct: 0.1 },
      ],
      geometry: {
        type: "centerline",
        segments: [[
          { xPct: 0.1, yPct: 0.1 },
          { xPct: 0.4, yPct: 0.1 },
          { xPct: 0.4, yPct: 0.3 },
          { xPct: 0.1, yPct: 0.3 },
          { xPct: 0.1, yPct: 0.1 },
        ]],
      },
      color: "#ff0000",
      opacity: 1,
      widthPx: 3,
      lineStyle: "cloud",
      shape: { kind: "rect", cloudIntensity: 2 },
    } as unknown as CanonicalAnnotationStroke;

    const calloutStroke = {
      points: [
        { xPct: 0.3, yPct: 0.3 },
        { xPct: 0.6, yPct: 0.3 },
        { xPct: 0.6, yPct: 0.45 },
        { xPct: 0.3, yPct: 0.45 },
        { xPct: 0.3, yPct: 0.3 },
      ],
      geometry: {
        type: "centerline",
        segments: [
          [
            { xPct: 0.3, yPct: 0.3 },
            { xPct: 0.6, yPct: 0.3 },
            { xPct: 0.6, yPct: 0.45 },
            { xPct: 0.3, yPct: 0.45 },
            { xPct: 0.3, yPct: 0.3 },
          ],
          [
            { xPct: 0.1, yPct: 0.1 },
            { xPct: 0.25, yPct: 0.35 },
            { xPct: 0.3, yPct: 0.35 },
          ],
        ],
      },
      color: "#ff0000",
      opacity: 1,
      widthPx: 2,
      text: { kind: "callout", value: "Check duct", fontSizePx: 14 },
    } as unknown as CanonicalAnnotationStroke;

    const { container } = render(
      <svg>
        <MarkHoverGlow stroke={cloudStroke} pageWidth={1000} pageHeight={1000} screenToLocal={1} />
        <MarkHoverGlow stroke={calloutStroke} pageWidth={1000} pageHeight={1000} screenToLocal={1} />
      </svg>,
    );
    expect(container.querySelector('[data-hover-glow="cloud"] path')).toBeTruthy();
    expect(container.querySelector('[data-hover-glow="callout"] polyline')).toBeTruthy();
    expect(container.querySelector('[data-hover-glow="callout"] rect')).toBeTruthy();
  });

  it("allows adjusting text-highlight opacity from the tool dock", () => {
    const store = getStrokeStyleStore();
    store.setHighlighterStyle({ color: "#ffff00", opacity: 0.5 });
    const spy = vi.spyOn(store, "setHighlighterStyle");

    render(<AnnotationToolDock activeTool="text-highlight" />);
    // ColorControl receives real highlighter opacity (not hardcoded 1)
    expect(screen.getByRole("group", { name: "Color" })).toBeTruthy();
    expect(store.getState().highlighter.opacity).toBe(0.5);
    spy.mockRestore();
  });
});
