// @vitest-environment jsdom
// Marks and looks that come from outside the stroke layer (the phone app's
// engine plan, KAL-953): native's Counter number is saved as one of the
// page's own new marks (one Undo step), and native's strip change takes only
// the look onto the mark as the page has it now.
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthrough-read-model/types";
import { createAnnotationAction, mutateSavedAnnotationsAction } from "@/app/actions/annotation-actions";
import { resetMarkupsStore } from "../markups/markups-store";
import { requestPropertiesApply } from "../properties-panel/properties-panel-store";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { ViewerHistoryProvider } from "../viewer-history";
import { requestAddMark } from "./add-mark-request";
import { StrokeLayer } from "./stroke-layer";
import { onAnnotationHistoryState } from "./undo-command-bus";

vi.mock("@/lib/release-channel", async (load) => ({
  ...(await load<typeof import("@/lib/release-channel")>()),
  isWebFeatureOn: (flag: string) => flag === "properties-panel",
}));
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: vi.fn(),
  mutateSavedAnnotationsAction: vi.fn(),
}));

const WALK = "22222222-2222-4222-8222-222222222222";
const PAGE = "floor:0";
const MARK = "11111111-1111-4111-8111-111111111111";
const points = [
  { xPct: 0.1, yPct: 0.1 }, { xPct: 0.7, yPct: 0.1 },
  { xPct: 0.7, yPct: 0.6 }, { xPct: 0.1, yPct: 0.6 },
  { xPct: 0.1, yPct: 0.1 },
];
const mark: AnnotationRecord = {
  id: MARK, walkthrough_id: WALK, floor_id: "floor", pageIndex: 0, kind: "pen", revision: 3,
  updated_at: "2026-12-01T00:00:00.000Z",
  stroke: { points, color: "#ff0000", opacity: 1, widthPx: 2, groupId: "g1", shape: { kind: "rect" } },
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ annotations: [mark] })));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.callback([{ isIntersecting: true, target } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    disconnect() {}
  });
  vi.stubGlobal("CSS", { escape: (value: string) => value });
});

afterEach(() => {
  cleanup();
  resetMarkupsStore();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function renderLayer() {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: WALK, isActive: true }}>
      <ViewerHistoryProvider walkthroughId={WALK}>
        <div data-testid="viewer-viewport">
          <div data-page-key={PAGE} data-page-width-pt="600" data-page-height-pt="800" />
          <StrokeLayer walkthroughId={WALK}
            floors={[{ id: "floor", name: "Floor", level_index: 0, active_asset_id: null, floor_assets: [] }]}
            pageCount={{ floor: 1 }} activeTool="pan" annotationsByPage={{ [PAGE]: [mark] }} />
        </div>
      </ViewerHistoryProvider>
    </ViewerActiveStateProvider>,
  );
}

it("saves a mark from outside as one of the page's own new marks, which Undo can take back", async () => {
  const counter = {
    points: [{ xPct: 0.4, yPct: 0.4 }, { xPct: 0.45, yPct: 0.4 }, { xPct: 0.45, yPct: 0.43 }, { xPct: 0.4, yPct: 0.43 }, { xPct: 0.4, yPct: 0.4 }],
    color: "#000000", opacity: 1, widthPx: 2,
    text: { kind: "text" as const, value: "#4", fontSizePx: 21.333 },
  };
  vi.mocked(createAnnotationAction).mockImplementation(async (input) => ({
    ok: true,
    annotation: {
      id: input.annotationId!, walkthroughId: WALK, floorId: input.floorId, pageIndex: input.pageIndex,
      kind: input.kind, stroke: input.stroke, revision: 1, updatedAt: "2026-12-17T00:00:00.000Z",
    },
  }));
  const states: Array<{ canUndo: boolean }> = [];
  const stop = onAnnotationHistoryState(WALK, (state) => states.push(state));
  renderLayer();
  await waitFor(() => expect(document.querySelector(`[data-annotation-id="${MARK}"]`)).not.toBeNull());
  await act(async () => {
    requestAddMark({ walkthroughId: "another", floorId: "floor", pageIndex: 0, kind: "pen", stroke: counter });
    requestAddMark({ walkthroughId: WALK, floorId: "floor", pageIndex: 7, kind: "pen", stroke: counter });
    requestAddMark({ walkthroughId: WALK, floorId: "floor", pageIndex: 0, kind: "pen", stroke: counter });
  });
  await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
  expect(vi.mocked(createAnnotationAction).mock.calls[0]![0]).toMatchObject({
    walkthroughId: WALK, floorId: "floor", pageIndex: 0, kind: "pen", stroke: counter,
  });
  await waitFor(() => expect(states.at(-1)?.canUndo).toBe(true));
  stop();
});

it("takes only the look from a paint-only change, onto the mark as the page has it", async () => {
  vi.mocked(mutateSavedAnnotationsAction).mockResolvedValue({ ok: false, reason: "Not in this test." } as never);
  renderLayer();
  await waitFor(() => expect(document.querySelector(`[data-annotation-id="${MARK}"]`)).not.toBeNull());
  // The layer turns the panel's saves on after its first render.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  // Native's copy is older: the mark was at another place there.
  const older = points.map((p) => ({ xPct: p.xPct + 0.2, yPct: p.yPct }));
  await act(async () => {
    requestPropertiesApply({
      walkthroughId: WALK,
      changes: [{
        annotationId: MARK,
        paintOnly: true,
        stroke: { points: older, color: "#2563eb", opacity: 0.5, widthPx: 6, shape: { kind: "rect", fillColor: "#ffff00", fillOpacity: 1 } },
      }],
    });
  });
  await waitFor(() => expect(mutateSavedAnnotationsAction).toHaveBeenCalled());
  const sent = JSON.stringify(vi.mocked(mutateSavedAnnotationsAction).mock.calls[0]![0]);
  const operation = (JSON.parse(sent) as { operations: Array<{ stroke: Record<string, unknown> }> }).operations[0]!;
  expect(operation.stroke).toMatchObject({
    points, color: "#2563eb", opacity: 0.5, widthPx: 6, groupId: "g1",
    shape: { kind: "rect", fillColor: "#ffff00", fillOpacity: 1 },
  });
});
