// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { resetMarkupsStore } from "../markups/markups-store";
import { setPropertiesPanelOpen } from "../properties-panel/properties-panel-store";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";

vi.mock("@/lib/release-channel", async (load) => ({
  ...(await load<typeof import("@/lib/release-channel")>()),
  isWebFeatureOn: (flag: string) => flag === "properties-panel",
}));
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
}));

const WALK = "walk-phone";
const PAGE = "floor:0";
const MARK = "11111111-1111-4111-8111-111111111111";
const points = [
  { xPct: 0.1, yPct: 0.1 }, { xPct: 0.7, yPct: 0.1 },
  { xPct: 0.7, yPct: 0.6 }, { xPct: 0.1, yPct: 0.6 },
  { xPct: 0.1, yPct: 0.1 },
];
const mark: AnnotationRecord = {
  id: MARK, walkthrough_id: WALK, floor_id: "floor", pageIndex: 0, kind: "pen", revision: 1,
  updated_at: "2026-12-01T00:00:00.000Z",
  stroke: { points, color: "#ff0000", opacity: 1, widthPx: 2, shape: { kind: "rect" } },
};

afterEach(() => {
  cleanup();
  resetMarkupsStore();
  setPropertiesPanelOpen(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("opens the phone sheet from both Properties controls, with the selected mark's fields (#650)", async () => {
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [mark] })));
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-device-width: 599px"), addEventListener() {}, removeEventListener() {},
  }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    disconnect() {}
  });
  vi.stubGlobal("CSS", { escape: (value: string) => value });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0, top: 0, right: 390, bottom: 600, width: 390, height: 600, x: 0, y: 0, toJSON: () => ({}),
  });
  render(
    <ViewerActiveStateProvider value={{ walkthroughId: WALK, isActive: true }}>
      <div data-popup-portal>
        <div data-testid="viewer-viewport">
          <div data-page-key={PAGE} data-page-width-pt="600" data-page-height-pt="800" />
          <StrokeLayer walkthroughId={WALK}
            floors={[{ id: "floor", name: "Floor", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ floor: 1 }} activeTool="select" annotationsByPage={{ [PAGE]: [mark] }} />
        </div>
      </div>
    </ViewerActiveStateProvider>,
  );
  const hit = await waitFor(() => {
    const target = document.querySelector(`[data-stroke-hit-segment^="${MARK}"]`);
    expect(target).not.toBeNull();
    return target!;
  });
  const press = { pointerId: 1, button: 0, clientX: 60, clientY: 60 };
  fireEvent.pointerDown(hit, press);
  fireEvent.pointerUp(hit, press);
  const properties = await screen.findByRole("button", { name: "Expand menu" });
  expect(screen.queryByTestId("properties-panel")).toBeNull();
  fireEvent.click(properties);
  // The phone's bottom sheet (components/phone-sheet), modal, over a backdrop.
  const panel = await screen.findByRole("dialog", { name: "Properties" });
  expect(panel.className).toContain("phone-sheet");
  expect(screen.getByTestId("properties-panel-backdrop")).toBeTruthy();
  expect(within(panel).getByLabelText<HTMLInputElement>("X").value).toBe("60");

  // Flush the slide-out timer after the sheet enters its closing phase.
  // A busy worker can otherwise miss the real-time waitFor deadline.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Close properties" }));
    });
    await act(async () => { await vi.runOnlyPendingTimersAsync(); });
    expect(screen.queryByTestId("properties-panel")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
  // The phone bar keeps More, as Survey's ('phone-mark-more'); a long press
  // (the mark's context menu) opens the same full mark menu.
  expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
  fireEvent.contextMenu(document.querySelector(`[data-stroke-hit-segment^="${MARK}"]`)!, { clientX: 60, clientY: 60 });
  const menu = await screen.findByRole("menu", { name: "Annotation" });
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Properties" }));
  expect(await screen.findByRole("dialog", { name: "Properties" })).toBeTruthy();
});
