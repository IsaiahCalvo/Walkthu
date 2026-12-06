// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => new Set<string>());
vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => flags.has(key),
}));
vi.mock("@/app/actions/account-actions", () => ({ saveCustomStampsAction: vi.fn() }));

import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { publishMarkups, resetMarkupsStore } from "./markups/markups-store";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { ToolOpacityPills } from "./annotation-tool-dock";
import { DEFAULT_STROKE_STYLE_STATE } from "./stroke-layer/stroke-style-store";
import { showsFillOpacity } from "./suite-opacity";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerToolbar } from "./viewer-toolbar";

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

describe("showsFillOpacity", () => {
  it("is on for a fill colour above 0%", () => {
    expect(showsFillOpacity("#00ff00", 0.3)).toBe(true);
    expect(showsFillOpacity("#00ff00", 0.01)).toBe(true);
    expect(showsFillOpacity("#00ff00", 1)).toBe(true);
  });

  it("is off with no fill colour, or a transparent colour", () => {
    expect(showsFillOpacity(undefined, 0.3)).toBe(false);
    expect(showsFillOpacity("none", 0.3)).toBe(false);
    expect(showsFillOpacity("transparent", 1)).toBe(false);
    expect(showsFillOpacity("rgba(0, 0, 0, 0)", 1)).toBe(false);
    expect(showsFillOpacity("", 1)).toBe(false);
    expect(showsFillOpacity("#00ff00", 0)).toBe(true);
    // Rounds to 0% in the pill, as Survey's opacityPercent does.
    expect(showsFillOpacity("#00ff00", 0.004)).toBe(true);
    expect(showsFillOpacity("#00ff00", Number.NaN)).toBe(false);
  });
});

describe("Fill opacity pill (suite-match)", () => {
  const rectStyle = DEFAULT_STROKE_STYLE_STATE.shapes["shape-rect"];

  it("keeps the armed shape's Fill pill at 0%", () => {
    const { rerender } = render(
      <ToolOpacityPills tool="shape-rect" style={{ ...rectStyle, fillColor: "#00ff00", fillOpacity: 0 }} onChange={() => {}} />,
    );
    expect(screen.getByTestId("markup-opacity-pill-border")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fill opacity: 0%" })).toBeTruthy();
    rerender(
      <ToolOpacityPills tool="shape-rect" style={{ ...rectStyle, fillColor: "transparent", fillOpacity: 1 }} onChange={() => {}} />,
    );
    expect(screen.queryByTestId("markup-opacity-pill-fill")).toBeNull();
    rerender(
      <ToolOpacityPills tool="shape-rect" style={{ ...rectStyle, fillColor: "#00ff00", fillOpacity: 0.1 }} onChange={() => {}} />,
    );
    expect(screen.getByRole("button", { name: /^Fill opacity: 10%$/ })).toBeTruthy();
    // A fill colour with no opacity of its own reads the default fill (30%).
    rerender(
      <ToolOpacityPills tool="shape-rect" style={{ ...rectStyle, fillColor: "#00ff00", fillOpacity: undefined }} onChange={() => {}} />,
    );
    expect(screen.getByRole("button", { name: /^Fill opacity: 30%$/ })).toBeTruthy();
  });

  it("keeps a picked shape's Fill pill at 0%", async () => {
    flags.add("suite-match");
    const mark = { id: "mark-a", stroke: { color: "#ff0000", opacity: 1, shape: { kind: "rect", fillColor: "#00ff00", fillOpacity: 0 } } } as AnnotationRecord;
    publishMarkups("walk-a", { "f:0": [mark] }, new Set([mark.id]));
    render(
      <ViewerActiveStateProvider value={{ walkthroughId: "walk-a", isActive: true }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: {
          kind: "pen",
          color: "#ff0000",
          widthPx: 2,
          opacity: 1,
          shapeKind: "rect",
          fillColor: "#00ff00",
          fillOpacity: 0,
        },
      });
    });
    await settle();
    expect(screen.getByTestId("markup-opacity-pill-border")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fill opacity: 0%" })).toBeTruthy();
  });
});
