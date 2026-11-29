// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: vi.fn() }));

import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { OpacityPill } from "./markup-style-controls";
import { restyledStroke } from "./stroke-layer/shape-geometry";
import {
  createStrokeStyleStore,
  DEFAULT_STROKE_STYLE_STATE,
  getStrokeStyleStore,
  sanitizeStrokeStyleState,
} from "./stroke-layer/stroke-style-store";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar } from "./viewer-toolbar";

/** useWebFeatureOn reads the flag after a microtask. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

function openPill(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

afterEach(() => {
  cleanup();
  flags.clear();
});

describe("OpacityPill", () => {
  it("shows the percent and Survey's five picks, checked on the current one", () => {
    const onChange = vi.fn();
    render(<OpacityPill value={1} color="#ff0000" onChange={onChange} />);
    const pill = screen.getByRole("button", { name: "Opacity: 100%" });
    expect(pill.getAttribute("data-tip")).toBe("Opacity");
    expect(pill.getAttribute("title")).toBeNull();
    fireEvent.click(pill);
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["100%", "75%", "50%", "25%", "10%"]);
    expect(options[0]!.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "50%" }));
    expect(onChange).toHaveBeenCalledWith(0.5);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("puts a slider value that is no pick at the top, checked, and a repeat pick changes nothing", () => {
    const onChange = vi.fn();
    render(<OpacityPill kind="fill" value={0.63} color="#00ff00" onChange={onChange} />);
    openPill(/^Fill opacity: 63%$/);
    const options = screen.getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["63%", "100%", "75%", "50%", "25%", "10%"]);
    expect(options.filter((option) => option.getAttribute("aria-selected") === "true")).toHaveLength(1);
    fireEvent.click(options[0]!);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("armed tool opacity pills (suite-match)", () => {
  beforeEach(() => {
    const store = getStrokeStyleStore();
    store.setPenStyle({ color: "#000000", opacity: 1, widthPx: 2 });
    store.setHighlighterStyle({ color: "#ffff00", opacity: 0.5, widthPx: 12 });
    store.setToolStyle("shape-rect", { opacity: 1, fillColor: undefined, fillOpacity: undefined });
  });

  it("is not there with the flag off", async () => {
    render(<AnnotationToolDock activeTool="pen" />);
    await settle();
    expect(screen.queryByRole("button", { name: /^Opacity/ })).toBeNull();
    expect(screen.getByRole("button", { name: /^Width/ })).toBeTruthy();
  });

  it("sits right after the pen's width pill and sets the pen's opacity", async () => {
    flags.add("suite-match");
    render(<AnnotationToolDock activeTool="pen" />);
    await settle();
    const width = screen.getByTestId("markup-width-pill");
    const opacity = screen.getByTestId("markup-opacity-pill-opacity");
    expect(width.nextElementSibling).toBe(opacity);
    openPill(/^Opacity: 100%$/);
    fireEvent.click(screen.getByRole("option", { name: "50%" }));
    expect(getStrokeStyleStore().getState().pen.opacity).toBe(0.5);
  });

  it("sets the highlighter's opacity", async () => {
    flags.add("suite-match");
    render(<AnnotationToolDock activeTool="highlighter" />);
    await settle();
    openPill(/^Opacity: 50%$/);
    fireEvent.click(screen.getByRole("option", { name: "25%" }));
    expect(getStrokeStyleStore().getState().highlighter.opacity).toBe(0.25);
  });

  it("gives a shape Border opacity, and Fill opacity once it has a fill", async () => {
    flags.add("suite-match");
    const store = getStrokeStyleStore();
    const { rerender } = render(<AnnotationToolDock activeTool="shape-rect" />);
    await settle();
    expect(screen.getByRole("button", { name: /^Border opacity: 100%$/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Fill opacity/ })).toBeNull();

    act(() => store.setToolStyle("shape-rect", { fillColor: "#00ff00", fillOpacity: 0.3 }));
    rerender(<AnnotationToolDock activeTool="shape-rect" />);
    const border = screen.getByTestId("markup-opacity-pill-border");
    expect(border.nextElementSibling).toBe(screen.getByTestId("markup-opacity-pill-fill"));

    openPill(/^Fill opacity: 30%$/);
    fireEvent.click(screen.getByRole("option", { name: "50%" }));
    expect(store.getState().shapes["shape-rect"]).toMatchObject({ opacity: 1, fillOpacity: 0.5 });

    openPill(/^Border opacity: 100%$/);
    fireEvent.click(screen.getByRole("option", { name: "75%" }));
    expect(store.getState().shapes["shape-rect"]).toMatchObject({ opacity: 0.75, fillOpacity: 0.5 });
  });
});

describe("selected mark opacity pills (suite-match)", () => {
  function renderSelected(selection: Parameters<typeof dispatchWalkthroughEvent<"walkthrough.stroke.selectionStyle.changed">>[1]["selection"]) {
    const listener = vi.fn();
    const remove = addWalkthroughEventListener("walkthrough.stroke.style.requested", ({ detail }) => listener(detail));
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

  it("is not there with the flag off", async () => {
    const { remove } = renderSelected({ kind: "pen", color: "#000000", widthPx: 2, opacity: 1, penType: "basic" });
    await settle();
    expect(screen.queryByTestId("markup-opacity-pill-opacity")).toBeNull();
    remove();
  });

  it("asks for one restyle of a picked pen stroke", async () => {
    flags.add("suite-match");
    const { listener, remove } = renderSelected({ kind: "pen", color: "#000000", widthPx: 2, opacity: 1, penType: "basic" });
    await settle();
    expect(screen.getByTestId("markup-width-pill").nextElementSibling).toBe(
      screen.getByTestId("markup-opacity-pill-opacity"),
    );
    openPill(/^Opacity: 100%$/);
    fireEvent.click(screen.getByRole("option", { name: "50%" }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith({ walkthroughId: "walk-a", patch: { opacity: 0.5 } });
    remove();
  });

  it("restyles a picked shape's border and fill apart", async () => {
    flags.add("suite-match");
    const { listener, remove } = renderSelected({
      kind: "pen",
      color: "#ff0000",
      widthPx: 2,
      opacity: 1,
      shapeKind: "rect",
      fillColor: "#00ff00",
      fillOpacity: 0.3,
    });
    await settle();
    openPill(/^Fill opacity: 30%$/);
    fireEvent.click(screen.getByRole("option", { name: "50%" }));
    expect(listener).toHaveBeenLastCalledWith({ walkthroughId: "walk-a", patch: { fillOpacity: 0.5 } });
    openPill(/^Border opacity: 100%$/);
    fireEvent.click(screen.getByRole("option", { name: "10%" }));
    expect(listener).toHaveBeenLastCalledWith({ walkthroughId: "walk-a", patch: { opacity: 0.1 } });
    remove();
  });

  it("shows no Fill opacity for a shape with no fill", async () => {
    flags.add("suite-match");
    const { remove } = renderSelected({
      kind: "pen",
      color: "#ff0000",
      widthPx: 2,
      opacity: 1,
      shapeKind: "ellipse",
      fillColor: "none",
    });
    await settle();
    expect(screen.getByTestId("markup-opacity-pill-border")).toBeTruthy();
    expect(screen.queryByTestId("markup-opacity-pill-fill")).toBeNull();
    remove();
  });
});

describe("border and fill opacity data", () => {
  const ring = [
    { xPct: 0.1, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.1 },
    { xPct: 0.3, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.3 },
    { xPct: 0.1, yPct: 0.1 },
  ];
  const rect = {
    color: "#ff0000",
    widthPx: 2,
    opacity: 1,
    points: ring,
    geometry: { type: "centerline" as const, segments: [ring] },
    shape: { kind: "rect" as const, fillColor: "#00ff00", fillOpacity: 0.3 },
  };

  it("keeps the fill's own opacity when the border's changes, and the other way round", () => {
    const border = restyledStroke({ ...rect, opacity: 0.5 }, {});
    expect(border.opacity).toBe(0.5);
    expect(border.shape).toEqual({ kind: "rect", fillColor: "#00ff00", fillOpacity: 0.3 });
    const fill = restyledStroke(rect, { fillOpacity: 0.75 });
    expect(fill.opacity).toBe(1);
    expect(fill.shape).toEqual({ kind: "rect", fillColor: "#00ff00", fillOpacity: 0.75 });
  });

  it("keeps a shape tool's fill opacity through the saved style", () => {
    const saved: unknown[] = [];
    const store = createStrokeStyleStore(DEFAULT_STROKE_STYLE_STATE, (state) => saved.push(JSON.parse(JSON.stringify(state))));
    store.setToolStyle("shape-ellipse", { opacity: 0.75, fillColor: "#00ff00", fillOpacity: 0.5 });
    const loaded = sanitizeStrokeStyleState(saved.at(-1));
    expect(loaded.shapes["shape-ellipse"]).toMatchObject({ opacity: 0.75, fillColor: "#00ff00", fillOpacity: 0.5 });
  });
});
