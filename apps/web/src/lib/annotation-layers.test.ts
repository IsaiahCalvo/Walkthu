import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYER_ID,
  addLayer,
  deleteLayer,
  hiddenLayerIds,
  isOnHiddenLayer,
  normalizeLayerState,
  renameLayer,
  resolveActiveLayerId,
  resolveLayerId,
  setLayerVisible,
  setPdfOpacity,
} from "./annotation-layers";

describe("annotation layers", () => {
  it("always has the default layer and drops bad entries", () => {
    const state = normalizeLayerState({
      layers: [{ id: "bad id", name: "x" }, { id: "a", name: "  A  " }, { id: "a", name: "dup" }],
      pdfOpacity: 4,
    });
    expect(state.layers.map((l) => l.id)).toEqual([DEFAULT_LAYER_ID, "a"]);
    expect(state.layers[1]!.name).toBe("A");
    expect(state.pdfOpacity).toBe(1);
    expect(normalizeLayerState(null).layers).toHaveLength(1);
  });

  it("adds layers with distinct names", () => {
    const one = addLayer(normalizeLayerState(null), { id: "l1" })!;
    expect(one.layer.name).toBe("Layer 1");
    const two = addLayer(one.state, { id: "l2", name: "Layer 1" })!;
    expect(two.layer.name).toBe("Layer 1 2");
    const renamed = renameLayer(two.state, "l2", "Layer 1");
    expect(renamed.layers.find((l) => l.id === "l2")!.name).toBe("Layer 1 2");
  });

  it("keeps the default layer when deleting, and moves orphans to it", () => {
    const state = addLayer(normalizeLayerState(null), { id: "l1" })!.state;
    expect(deleteLayer(state, DEFAULT_LAYER_ID).layers).toHaveLength(2);
    const after = deleteLayer(state, "l1");
    expect(after.layers).toHaveLength(1);
    expect(resolveLayerId({ layerId: "l1" }, after)).toBe(DEFAULT_LAYER_ID);
    expect(resolveActiveLayerId(after, "l1")).toBe(DEFAULT_LAYER_ID);
  });

  it("hides marks on hidden layers only", () => {
    let state = addLayer(normalizeLayerState(null), { id: "l1" })!.state;
    expect(hiddenLayerIds(state)).toBeNull();
    state = setLayerVisible(state, "l1", false);
    expect(isOnHiddenLayer({ layerId: "l1" }, state)).toBe(true);
    expect(isOnHiddenLayer({}, state)).toBe(false);
    expect(isOnHiddenLayer({ layerId: "gone" }, state)).toBe(false);
  });

  it("clamps page opacity", () => {
    expect(setPdfOpacity(normalizeLayerState(null), -1).pdfOpacity).toBe(0);
    expect(setPdfOpacity(normalizeLayerState(null), 0.5).pdfOpacity).toBe(0.5);
  });
});
