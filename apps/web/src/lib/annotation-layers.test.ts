import { describe, expect, it } from "vitest";
import {
  DEFAULT_LAYER_ID,
  hiddenLayerIds,
  isOnHiddenLayer,
  normalizeLayerState,
  resolveActiveLayerId,
  resolveLayerId,
  setLayerVisible,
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

  it("moves the marks of a deleted layer to the default one", () => {
    const state = normalizeLayerState(null);
    expect(resolveLayerId({ layerId: "l1" }, state)).toBe(DEFAULT_LAYER_ID);
    expect(resolveActiveLayerId(state, "l1")).toBe(DEFAULT_LAYER_ID);
  });

  it("hides marks on hidden layers only", () => {
    let state = normalizeLayerState({ layers: [{ id: "l1", name: "Layer 1" }] });
    expect(hiddenLayerIds(state)).toBeNull();
    state = setLayerVisible(state, "l1", false);
    expect(isOnHiddenLayer({ layerId: "l1" }, state)).toBe(true);
    expect(isOnHiddenLayer({}, state)).toBe(false);
    expect(isOnHiddenLayer({ layerId: "gone" }, state)).toBe(false);
  });

  it("clamps page opacity", () => {
    expect(normalizeLayerState({ pdfOpacity: -1 }).pdfOpacity).toBe(0);
    expect(normalizeLayerState({ pdfOpacity: 0.5 }).pdfOpacity).toBe(0.5);
  });
});
