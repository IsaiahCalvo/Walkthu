import { describe, expect, it } from "vitest";
import { normalizeAnnotationStroke } from "./annotation-mutation";

const points = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.2, yPct: 0.2 },
];
const line = {
  points,
  geometry: { type: "centerline" as const, segments: [points] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};

describe("mark layers", () => {
  it("keeps a layer id, drops the default one and refuses bad ids", () => {
    const onLayer = normalizeAnnotationStroke({ ...line, layerId: "layer-1" });
    expect(onLayer.ok && onLayer.value.layerId).toBe("layer-1");
    const onDefault = normalizeAnnotationStroke({ ...line, layerId: "default" });
    expect(onDefault.ok && "layerId" in onDefault.value).toBe(false);
    expect(normalizeAnnotationStroke({ ...line, layerId: "bad id" }).ok).toBe(false);
    expect(normalizeAnnotationStroke({ ...line, layerId: 4 }).ok).toBe(false);
  });
});
