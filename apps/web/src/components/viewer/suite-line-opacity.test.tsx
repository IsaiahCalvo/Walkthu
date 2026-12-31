// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: vi.fn() }));

import type { AnnotationRecord } from "@/lib/walkthroughs";
import { publishMarkups, resetMarkupsStore } from "./markups/markups-store";
import type { CanonicalAnnotationStroke } from "@/lib/annotation-mutation";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { mapSourceAnnotation } from "@/lib/pdf-export/annotation-mapping";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { shapeDraftStroke } from "./stroke-layer/shape-geometry";
import {
  createStrokeStyleStore,
  DEFAULT_STROKE_STYLE_STATE,
  getStrokeStyleStore,
  sanitizeStrokeStyleState,
} from "./stroke-layer/stroke-style-store";
import { DRAWN_OPACITY_TOOLS, isPickedLine, LINE_OPACITY_TOOLS, withDrawnOpacity } from "./suite-opacity";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar } from "./viewer-toolbar";

/** useWebFeatureOn reads the flag after a microtask. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

afterEach(() => {
  cleanup();
  flags.clear();
  resetMarkupsStore();
});

describe("line and arrow opacity rules", () => {
  it("covers the Line, Arrow and Polyline tools only", () => {
    expect([...LINE_OPACITY_TOOLS]).toEqual(["shape-line", "shape-arrow", "shape-polyline"]);
    // New marks take the armed pill's stroke opacity: lines, arrows and the
    // shapes with a Border opacity pill, measured ones too.
    expect([...DRAWN_OPACITY_TOOLS]).toEqual([
      "shape-line",
      "shape-arrow",
      "shape-polyline",
      "shape-rect",
      "shape-ellipse",
      "shape-polygon",
      "shape-cloud",
      "measure-area",
      "measure-perimeter",
      "measure-wall-area",
      "measure-volume",
    ]);
    expect(DRAWN_OPACITY_TOOLS.has("measure-length")).toBe(false);
    expect(DRAWN_OPACITY_TOOLS.has("pen")).toBe(false);
  });

  it("reads a picked line, arrow or polyline, never a measurement or a text box", () => {
    expect(isPickedLine({ shapeKind: "line" })).toBe(true);
    expect(isPickedLine({ shapeKind: "arrow" })).toBe(true);
    expect(isPickedLine({ shapeKind: "polyline" })).toBe(true);
    expect(isPickedLine({ shapeKind: "polyline", measure: true })).toBe(false);
    expect(isPickedLine({ shapeKind: "line", measure: true })).toBe(false);
    expect(isPickedLine({ shapeKind: "rect" })).toBe(false);
    expect(isPickedLine({})).toBe(false);
  });

  it("draws a line at the tool's opacity with the flag, and at 100% without it", () => {
    const line = shapeDraftStroke({
      tool: "shape-line",
      start: { xPct: 0.1, yPct: 0.1 },
      end: { xPct: 0.6, yPct: 0.4 },
      constrain: false,
      pageWidth: 800,
      pageHeight: 600,
      color: "#ff0000",
      widthPx: 2.667,
      endArrowhead: "vShape",
    })!;
    expect(line.opacity).toBe(1);
    expect(withDrawnOpacity(line, "shape-arrow", 0.5, true).opacity).toBe(0.5);
    expect(withDrawnOpacity(line, "shape-line", 0.25, true)).toEqual({ ...line, opacity: 0.25 });
    // Flag off: exactly as before.
    expect(withDrawnOpacity(line, "shape-line", 0.5, false)).toBe(line);
    // Other tools, and opacities the save would refuse, change nothing.
    expect(withDrawnOpacity(line, "measure-length", 0.5, true)).toBe(line);
    expect(withDrawnOpacity(line, "shape-line", 0, true)).toEqual({ ...line, opacity: 0 });
    expect(withDrawnOpacity(line, "shape-line", -0.1, true)).toBe(line);
    expect(withDrawnOpacity(line, "shape-line", Number.NaN, true)).toBe(line);
    expect(withDrawnOpacity(line, "shape-line", undefined, true)).toBe(line);
  });

  it("exports a line and an arrow at their opacity", () => {
    const line = shapeDraftStroke({
      tool: "shape-line",
      start: { xPct: 0.1, yPct: 0.1 },
      end: { xPct: 0.6, yPct: 0.4 },
      constrain: false,
      pageWidth: 800,
      pageHeight: 600,
      color: "#ff0000",
      widthPx: 2.667,
    })!;
    const arrow = shapeDraftStroke({
      tool: "shape-line",
      start: { xPct: 0.1, yPct: 0.1 },
      end: { xPct: 0.6, yPct: 0.4 },
      constrain: false,
      pageWidth: 800,
      pageHeight: 600,
      color: "#ff0000",
      widthPx: 2.667,
      endArrowhead: "vShape",
    })!;
    const [plain] = mapSourceAnnotation({
      id: "a",
      kind: "pen",
      stroke: withDrawnOpacity(line, "shape-line", 0.5, true) as CanonicalAnnotationStroke,
    });
    expect(plain).toMatchObject({ type: "line", opacity: 0.5 });
    const [headed] = mapSourceAnnotation({
      id: "b",
      kind: "pen",
      stroke: withDrawnOpacity(arrow, "shape-arrow", 0.25, true) as CanonicalAnnotationStroke,
    });
    expect(headed).toMatchObject({ type: "ink", opacity: 0.25 });
  });
});

describe("armed line and arrow opacity pill (suite-match)", () => {
  beforeEach(() => {
    const store = getStrokeStyleStore();
    store.setToolStyle("shape-line", { opacity: 1 });
    store.setToolStyle("shape-arrow", { opacity: 1 });
  });

  it("is not there with the flag off", async () => {
    render(<AnnotationToolDock activeTool="shape-line" />);
    await settle();
    expect(screen.queryByTestId("markup-opacity-pill-opacity")).toBeNull();
  });

  it.each(["shape-line", "shape-arrow"] as const)(
    "sits right after the %s width pill and sets that tool's opacity",
    async (tool) => {
      flags.add("suite-match");
      render(<AnnotationToolDock activeTool={tool} />);
      await settle();
      const opacity = screen.getByTestId("markup-opacity-pill-opacity");
      expect(screen.getByTestId("markup-width-pill").nextElementSibling).toBe(opacity);
      expect(screen.queryByTestId("markup-opacity-pill-border")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: /^Opacity: 100%$/ }));
      const slider = screen.getByRole("slider", { name: "Opacity" });
      expect(slider.getAttribute("aria-valuenow")).toBe("100");
      vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({ left: 0, width: 100 } as DOMRect);
      fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 25 });
      expect(getStrokeStyleStore().getState().shapes[tool].opacity).toBe(0.25);
      fireEvent.pointerUp(slider, { pointerId: 1, clientX: 25 });
      expect(getStrokeStyleStore().getState().shapes[tool].opacity).toBe(0.25);
    },
  );

  it("keeps the line's and arrow's opacity through the saved style", () => {
    const saved: unknown[] = [];
    const store = createStrokeStyleStore(DEFAULT_STROKE_STYLE_STATE, (state) =>
      saved.push(JSON.parse(JSON.stringify(state))),
    );
    store.setToolStyle("shape-line", { opacity: 0.5 });
    store.setToolStyle("shape-arrow", { opacity: 0.75 });
    const loaded = sanitizeStrokeStyleState(saved.at(-1));
    expect(loaded.shapes["shape-line"].opacity).toBe(0.5);
    expect(loaded.shapes["shape-arrow"].opacity).toBe(0.75);
  });

  it("gives the armed polyline an opacity pill, and the measures none", async () => {
    flags.add("suite-match");
    const { rerender } = render(<AnnotationToolDock activeTool="shape-polyline" />);
    await settle();
    expect(screen.getByTestId("markup-opacity-pill-opacity")).toBeTruthy();
    rerender(<AnnotationToolDock activeTool="measure-length" />);
    expect(screen.queryByTestId("markup-opacity-pill-opacity")).toBeNull();
  });
});

describe("picked line and arrow opacity pill (suite-match)", () => {
  function renderSelected(
    selection: Parameters<typeof dispatchWalkthroughEvent<"walkthrough.stroke.selectionStyle.changed">>[1]["selection"],
  ) {
    const listener = vi.fn();
    const remove = addWalkthroughEventListener("walkthrough.stroke.opacity.commit", ({ detail }) => listener(detail));
    const annotations = selection ? [{
      id: "mark-a",
      stroke: {
        color: selection.color,
        opacity: selection.opacity,
        shape: { kind: selection.shapeKind },
      },
    } as AnnotationRecord] : [];
    publishMarkups("walk-a", { "f:0": annotations }, new Set(annotations.map((mark) => mark.id)));
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", { walkthroughId: "walk-a", selection });
    });
    return { listener, remove };
  }

  const line = {
    kind: "pen" as const,
    color: "#ff0000",
    widthPx: 2.667,
    opacity: 1,
    shapeKind: "line",
    lineStyle: "solid" as const,
    startArrowhead: "none" as const,
    endArrowhead: "vShape" as const,
    fillColor: "none",
  };

  it("is not there with the flag off", async () => {
    const { remove } = renderSelected(line);
    await settle();
    expect(screen.queryByTestId("markup-opacity-pill-opacity")).toBeNull();
    remove();
  });

  it("asks for one restyle of a picked arrow's opacity", async () => {
    flags.add("suite-match");
    const { listener, remove } = renderSelected(line);
    await settle();
    expect(screen.getByTestId("markup-width-pill").nextElementSibling).toBe(
      screen.getByTestId("markup-opacity-pill-opacity"),
    );
    fireEvent.click(screen.getByRole("button", { name: /^Opacity: 100%$/ }));
    const slider = screen.getByRole("slider", { name: "Opacity" });
    vi.spyOn(slider, "getBoundingClientRect").mockReturnValue({ left: 0, width: 100 } as DOMRect);
    fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 50 });
    fireEvent.pointerUp(slider, { pointerId: 1, clientX: 50 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ walkthroughId: "walk-a", channel: "opacity", value: 0.5 }));
    remove();
  });

  it("shows a picked line's own opacity", async () => {
    flags.add("suite-match");
    const { remove } = renderSelected({ ...line, shapeKind: "arrow", opacity: 0.63 });
    await settle();
    expect(screen.getByRole("button", { name: /^Opacity: 63%$/ })).toBeTruthy();
    remove();
  });

  it("gives a picked polyline an opacity pill, and a picked measurement none", async () => {
    flags.add("suite-match");
    const first = renderSelected({ ...line, measure: true });
    await settle();
    expect(screen.queryByTestId("markup-opacity-pill-opacity")).toBeNull();
    first.remove();
    cleanup();
    const second = renderSelected({ ...line, shapeKind: "polyline" });
    await settle();
    expect(screen.getByTestId("markup-opacity-pill-opacity")).toBeTruthy();
    second.remove();
  });
});
