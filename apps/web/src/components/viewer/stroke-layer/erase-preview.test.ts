// @vitest-environment jsdom
import { expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { createErasePreview } from "./erase-preview";

const ink: AnnotationRecord = {
  id: "ink", walkthrough_id: "w", floor_id: "f", pageIndex: 0, kind: "pen", revision: 1, updated_at: "2026-10-16T00:00:00Z",
  stroke: { points: [{ xPct: .1, yPct: .5 }, { xPct: .9, yPct: .5 }], color: "#000000", widthPx: 4, opacity: .4 },
};
function fixture(mode: "partial" | "entire") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const mask = document.createElementNS(svg.namespaceURI, "g") as SVGGElement;
  const mark = document.createElementNS(svg.namespaceURI, "path") as SVGPathElement;
  mark.dataset.annotationId = "ink"; mark.style.opacity = ".7";
  svg.append(mask, mark); document.body.append(svg);
  return { svg, mask, mark, preview: createErasePreview(svg, mask, "mask", [ink], 1000, 500, 12, mode) };
}
it("fades only swept ink in partial mode and restores its preview on cancellation", () => {
  const f = fixture("partial");
  try {
    f.preview.append({ xPct: .5, yPct: .4 }); f.preview.append({ xPct: .5, yPct: .6 });
    expect(f.mark.getAttribute("mask")).toBe("url(#mask)");
    expect(f.mask.querySelector("path")?.getAttribute("stroke")).toBe("#4d4d4d");
    expect(f.mark.style.opacity).toBe("0.7");
    f.preview.clear(); expect(f.mark.hasAttribute("mask")).toBe(false); expect(f.mask.childElementCount).toBe(0);
  } finally { f.preview.clear(); f.svg.remove(); }
});
it("dims a whole mark once and restores its prior opacity without a data edit", () => {
  const f = fixture("entire");
  try {
    f.preview.append({ xPct: .5, yPct: .5 }); f.preview.append({ xPct: .6, yPct: .5 });
    expect(Number(f.mark.style.opacity)).toBeCloseTo(.21); expect(f.mark.style.visibility).toBe("");
    expect(ink.stroke.opacity).toBe(.4);
    f.preview.clear(); expect(f.mark.style.opacity).toBe("0.7");
  } finally { f.preview.clear(); f.svg.remove(); }
});
it("finds a portaled mark only in its own page", () => {
  const f=fixture("entire"), page=document.createElement("div"), other=document.createElement("div");
  page.dataset.pageKey="one"; other.dataset.pageKey="two";
  document.body.append(page,other);page.append(f.svg);
  const sibling=document.createElementNS(f.svg.namespaceURI,"svg"); sibling.append(f.mark);page.append(sibling);
  const duplicate=f.mark.cloneNode(true) as SVGPathElement;other.append(duplicate);
  const preview=createErasePreview(f.svg,f.mask,"mask",[ink],1000,500,12,"entire");
  try {
    preview.append({xPct:.5,yPct:.5});
    expect(Number(f.mark.style.opacity)).toBeCloseTo(.21); expect(duplicate.style.opacity).toBe("0.7");
  } finally {preview.clear();page.remove();other.remove();}
});
