// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLayerVisible } from "@/lib/annotation-layers";
import { addLayer } from "@/vendor/survey-viewer/src/utils/layers";
import {
  loadAnnotationLayersAction,
  saveAnnotationLayersAction,
} from "@/app/actions/annotation-layer-actions";
import { changeLayers, getLayersSnapshot, layersWaiting, resetLayersStore, setActiveLayer, startLayers } from "./layers-store";

vi.mock("@/app/actions/annotation-layer-actions", () => ({
  loadAnnotationLayersAction: vi.fn(),
  saveAnnotationLayersAction: vi.fn(),
}));

const id = "00000000-0000-4000-8000-000000000001";
const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  resetLayersStore();
  vi.mocked(loadAnnotationLayersAction).mockResolvedValue({
    ok: true,
    layers: { layers: [{ id: "default", name: "Default layer", visible: true }], pdfOpacity: 1 },
    revision: 2,
  });
  vi.mocked(saveAnnotationLayersAction).mockImplementation(async ({ layers, expectedRevision }) => ({
    ok: true,
    layers,
    revision: expectedRevision + 1,
  }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("layers store", () => {
  it("shows a change at once and saves it with the server revision", async () => {
    startLayers(id);
    await flush();
    changeLayers(id, (state) => addLayer(state, { id: "l1" })!.state);
    expect(getLayersSnapshot(id)).toMatchObject({ pending: true });
    expect(getLayersSnapshot(id).layers.layers).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(500);
    await flush();
    expect(saveAnnotationLayersAction).toHaveBeenCalledWith(expect.objectContaining({ expectedRevision: 2 }));
    expect(getLayersSnapshot(id).pending).toBe(false);
  });

  it("keeps an offline change and sends it when back online", async () => {
    startLayers(id);
    await flush();
    vi.mocked(saveAnnotationLayersAction).mockRejectedValueOnce(new Error("offline"));
    changeLayers(id, (state) => setLayerVisible(state, "default", false));
    await vi.advanceTimersByTimeAsync(500);
    await flush();
    expect(getLayersSnapshot(id).pending).toBe(true);
    expect(JSON.parse(window.localStorage.getItem(`walkthru:layers:${id}`)!).pending).toBe(true);
    window.dispatchEvent(new Event("online"));
    await flush();
    expect(saveAnnotationLayersAction).toHaveBeenCalledTimes(2);
    expect(getLayersSnapshot(id).pending).toBe(false);
  });

  it("sends a change again by itself while the browser stays online (#1002)", async () => {
    startLayers(id);
    await flush();
    vi.mocked(saveAnnotationLayersAction).mockRejectedValueOnce(new Error("stalled"));
    changeLayers(id, (state) => setLayerVisible(state, "default", false));
    await vi.advanceTimersByTimeAsync(500);
    await flush();
    expect(layersWaiting(id)).toBe(true);
    // The store set its timer when the module loaded, before the fake clock.
    document.dispatchEvent(new Event("visibilitychange"));
    await flush();
    expect(saveAnnotationLayersAction).toHaveBeenCalledTimes(2);
    expect(layersWaiting(id)).toBe(false);
  });

  it("remembers the active layer and falls back when it is gone", async () => {
    changeLayers(id, (state) => addLayer(state, { id: "l1" })!.state);
    setActiveLayer(id, "l1");
    expect(getLayersSnapshot(id).activeLayerId).toBe("l1");
    changeLayers(id, (state) => ({ ...state, layers: state.layers.filter((layer) => layer.id !== "l1") }));
    expect(getLayersSnapshot(id).activeLayerId).toBe("default");
  });
});
