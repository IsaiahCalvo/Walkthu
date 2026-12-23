// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ViewerActiveStateProvider } from "../viewer-active-state";
import { StrokeLayer } from "./stroke-layer";
import { PNG_SRC } from "@/lib/inserted-image.test-helper";
import { requestInsertImage } from "@/lib/inserted-image";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";

const createAnnotationAction = vi.fn();
vi.mock("@/app/actions/annotation-actions", () => ({
  createAnnotationAction: (...args: unknown[]) => createAnnotationAction(...args),
  mutateSavedAnnotationsAction: vi.fn(),
}));
vi.mock("@/lib/release-channel", () => ({ isWebFeatureOn: (key: string) => key === "insert-image" }));
// jsdom has no canvas: hand back the shrunk picture directly.
vi.mock("@/lib/inserted-image", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/inserted-image")>()),
  imageFileToStrokeImage: async () => ({ src: PNG_SRC, width: 400, height: 200 }),
}));

const ring = [
  { xPct: 0.1, yPct: 0.2 },
  { xPct: 0.3, yPct: 0.2 },
  { xPct: 0.3, yPct: 0.4 },
  { xPct: 0.1, yPct: 0.4 },
  { xPct: 0.1, yPct: 0.2 },
];
const imageMark = {
  id: "11111111-1111-4111-8111-111111111111",
  walkthrough_id: "walkthrough-1",
  floor_id: "floor-1",
  pageIndex: 0,
  kind: "pen" as const,
  stroke: {
    points: ring,
    geometry: { type: "centerline" as const, segments: [ring] },
    color: "#000000",
    opacity: 1,
    widthPx: 1,
    shape: { kind: "rect" as const },
    image: { src: PNG_SRC, width: 2, height: 2 },
  },
  updated_at: "2026-11-16T00:00:00.000Z",
};

function renderLayer(marks: (typeof imageMark)[] = []) {
  return render(
    <ViewerActiveStateProvider value={{ walkthroughId: "walkthrough-1", isActive: true }}>
      <div data-testid="viewer-viewport">
        <div data-page-key="floor-1:0" />
        <StrokeLayer
          walkthroughId="walkthrough-1"
          floors={[{ id: "floor-1", name: "Floor 1", level_index: 0, active_asset_id: null, floor_assets: [] }]}
          pageCount={{ "floor-1": 1 }}
          activeTool="select"
          annotationsByPage={{ "floor-1:0": marks }}
        />
      </div>
    </ViewerActiveStateProvider>,
  );
}

describe("StrokeLayer images", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private callback: IntersectionObserverCallback) {}
        observe(target: Element) {
          this.callback(
            [{ isIntersecting: true, target } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
        }
        disconnect() {}
      },
    );
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      right: 1_000,
      bottom: 500,
      width: 1_000,
      height: 500,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    createAnnotationAction.mockImplementation(async (input) => ({
      ok: true,
      annotation: { ...input, id: input.annotationId, revision: 1, createdAt: "2026-11-16T00:00:00.000Z", updatedAt: "2026-11-16T00:00:00.000Z" },
    }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("draws the picture across the mark's box", async () => {
    renderLayer([imageMark]);
    await waitFor(() => expect(document.querySelector("[data-mark-image]")).not.toBeNull());
    const image = document.querySelector("[data-mark-image]")!;
    expect(image.getAttribute("href")).toBe(PNG_SRC);
    expect(image.getAttribute("transform")).toMatch(/^matrix\(/);
    // The mark keeps its hit target so it picks, moves and deletes like a rect.
    expect(document.querySelector(`[data-annotation-id="${imageMark.id}"]`)).not.toBeNull();
  });

  it("places an added picture on the page under the spot and saves it as a mark", async () => {
    const styles: unknown[] = [];
    const off = addWalkthroughEventListener("walkthrough.stroke.selectionStyle.changed", ({ detail }) => {
      styles.push(detail.selection);
    });
    renderLayer();
    await waitFor(() => expect(document.querySelector('svg[data-stroke-layer-page="floor-1:0"]')).not.toBeNull());
    // The Nightly flag turns on just after the first render.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    requestInsertImage({
      walkthroughId: "walkthrough-1",
      file: new Blob(["x"], { type: "image/png" }),
      at: { clientX: 500, clientY: 250 },
    });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    const stroke = createAnnotationAction.mock.calls[0]![0].stroke;
    expect(stroke.image).toEqual({ src: PNG_SRC, width: 400, height: 200 });
    expect(stroke.shape).toEqual({ kind: "rect" });
    // Centred on the middle of the page.
    const xs = stroke.points.map((p: { xPct: number }) => p.xPct);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0.5);
    // It is the pick, ready to move and size, as in Survey.
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
    // A picture has no colour, line or fill to set, on the tool bar or its own bar.
    expect(styles.filter(Boolean)).toEqual([]);
    expect(await screen.findByRole("button", { name: /^Delete/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Line" })).toBeNull();
    off();
  });

  it("keeps an aimed picture on the pointer until a press on the page, or Escape", async () => {
    renderLayer();
    await waitFor(() => expect(document.querySelector('svg[data-stroke-layer-page="floor-1:0"]')).not.toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    const file = new Blob(["x"], { type: "image/png" });
    const hold = async () => {
      requestInsertImage({ walkthroughId: "walkthrough-1", file, aim: true });
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      fireEvent.pointerMove(document.body, { pointerType: "mouse", clientX: 500, clientY: 250 });
      expect(document.querySelector("[data-held-mark] img")?.getAttribute("src")).toBe(PNG_SRC);
    };
    await hold();
    expect(createAnnotationAction).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(document.querySelector("[data-held-mark]")).toBeNull();
    await hold();
    fireEvent.pointerDown(document.body, { button: 0, pointerType: "mouse", clientX: 500, clientY: 250 });
    await waitFor(() => expect(createAnnotationAction).toHaveBeenCalledTimes(1));
    // One picture, one press.
    expect(document.querySelector("[data-held-mark]")).toBeNull();
    await waitFor(() => expect(document.querySelector("[data-stroke-selection]")).not.toBeNull());
  });

  it("ignores pictures meant for another walkthrough", async () => {
    renderLayer();
    await waitFor(() => expect(document.querySelector('svg[data-stroke-layer-page="floor-1:0"]')).not.toBeNull());
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    requestInsertImage({ walkthroughId: "other", file: new Blob(["x"], { type: "image/png" }) });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(createAnnotationAction).not.toHaveBeenCalled();
  });
});
