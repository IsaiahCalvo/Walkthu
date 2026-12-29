import { describe, expect, it } from "vitest";
import { normalizeLayerState } from "@/lib/annotation-layers";
import { mergeLayers } from "./merge-layers";

const list = (...names: string[]) =>
  normalizeLayerState({ layers: ["default", ...names].map((name) => ({ id: name, name, visible: true })) });
const names = (state: ReturnType<typeof list>) => state.layers.map((layer) => layer.name);

describe("mergeLayers", () => {
  it("keeps a layer added on either side", () => {
    expect(names(mergeLayers(list(), list("A"), list("B")))).toEqual(["default", "B", "A"]);
  });

  it("keeps two layers of one name apart", () => {
    const mine = normalizeLayerState({ layers: [{ id: "default" }, { id: "m", name: "Layer 1" }] });
    const theirs = normalizeLayerState({ layers: [{ id: "default" }, { id: "t", name: "Layer 1" }] });
    expect(mergeLayers(normalizeLayerState(null), mine, theirs).layers.map(({ id, name }) => [id, name])).toEqual([
      ["default", "Default layer"], ["t", "Layer 1"], ["m", "Layer 1 2"],
    ]);
  });

  it("leaves out a layer deleted on either side", () => {
    expect(names(mergeLayers(list("A", "B"), list("B"), list("A", "B", "C")))).toEqual(["default", "B", "C"]);
    expect(names(mergeLayers(list("A", "B"), list("A", "B", "C"), list("B")))).toEqual(["default", "B", "C"]);
  });

  it("takes the new name from one side and the eye from the other", () => {
    const base = list("A");
    const mine = normalizeLayerState({ ...base, layers: base.layers.map((layer) => (layer.id === "A" ? { ...layer, visible: false } : layer)) });
    const theirs = normalizeLayerState({ ...base, pdfOpacity: 0.5, layers: base.layers.map((layer) => (layer.id === "A" ? { ...layer, name: "Power" } : layer)) });
    expect(mergeLayers(base, mine, theirs)).toEqual({
      pdfOpacity: 0.5,
      layers: [expect.objectContaining({ id: "default" }), { id: "A", name: "Power", visible: false }],
    });
  });

  it("deletes nothing when nobody kept what both started from", () => {
    expect(names(mergeLayers(null, list("A"), list("B")))).toEqual(["default", "B", "A"]);
  });
});
