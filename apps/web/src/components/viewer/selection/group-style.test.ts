import { describe, expect, it } from "vitest";
import type { AnnotationStroke } from "@/app/actions/annotation-actions";
import { groupPaintChange, groupStyle } from "./group-style";
import { quickBarMark, type PickedMark } from "./quick-bar-pick";

const mark = (patch: Partial<AnnotationStroke>, kind: PickedMark["kind"] = "pen"): PickedMark => ({
  kind,
  stroke: { color: "#ff0000", widthPx: 4, opacity: 1, points: [], ...patch } as AnnotationStroke,
});
const shape = (kind: string, patch: Partial<AnnotationStroke> = {}, extra: object = {}) =>
  mark({ shape: { kind, ...extra } as AnnotationStroke["shape"], ...patch });

describe("the settings row for several picked marks", () => {
  it("shows the first mark's settings when they agree", () => {
    const row = groupStyle([shape("rect"), shape("rect")])!;
    expect(row.look.tool).toBe("shape-rect");
    expect(row).toMatchObject({ width: true, opacity: "border", lineStyle: true, cloud: true, fillOpacity: null, ends: null });
    expect(Object.values(row.look.mixed!)).not.toContain(true);
  });

  it("says Mixed for each setting that differs", () => {
    const row = groupStyle([
      shape("rect", { color: "#0000ff", lineStyle: "dashed" }),
      shape("rect", { widthPx: 9, opacity: 0.5 }, { fillColor: "#00ff00", fillOpacity: 0.4 }),
    ])!;
    expect(row.look.mixed).toMatchObject({ color: true, opacity: true, width: true, lineStyle: true, fill: true });
    expect(row.fillOpacity).toEqual({ value: 0, mixed: true });
  });

  it("shows a setting only some of the marks take, from the first that takes it", () => {
    const row = groupStyle([mark({}), shape("rect", { lineStyle: "dotted" })])!;
    expect(row).toMatchObject({ lineStyle: true, opacity: "border" });
    expect(row.look).toMatchObject({ lineStyle: "dotted", fillable: true });
    expect(row.look.mixed!.lineStyle).toBe(false);
  });

  it("shows the ends when any mark has them", () => {
    const line = shape("line");
    const arrow = shape("arrow", {}, { arrowheadStyle: "vShape" });
    expect(groupStyle([line, arrow])!.ends).toEqual({ start: "none", end: "none", mixed: true });
    expect(groupStyle([arrow, shape("rect")])!.ends).toEqual({ start: "none", end: "vShape", mixed: false });
    expect(groupStyle([shape("rect"), shape("rect")])!.ends).toBeNull();
  });

  it("shows the pen type for pen strokes alone", () => {
    expect(groupStyle([mark({}), mark({})])!.penType).toEqual({ value: "basic" });
    expect(groupStyle([mark({}), mark({ penType: "pro" })])!.penType).toEqual({ value: null });
    expect(groupStyle([mark({}), shape("line")])!.penType).toBeNull();
  });

  it("shows the PDF's own marks, alone and with yours", () => {
    const line = quickBarMark(shape("arrow", { color: "#0000ff" }, { arrowheadStyle: "vShape" }))!;
    expect(groupStyle([], [line])).toMatchObject({
      look: { color: "#0000ff" }, width: true, lineStyle: true, penType: null, words: null, ends: { start: "none", end: "vShape" },
    });
    const both = groupStyle([shape("rect", { widthPx: 9 })], [line])!;
    expect(both).toMatchObject({ opacity: "border", ends: { start: "none", end: "vShape" } });
    expect(both.look.mixed).toMatchObject({ color: true, width: true });
    expect(groupStyle([], [{ ...line, locked: true }])).toBeNull();
  });

  it("gives a PDF's mark on words a colour and an opacity, and no width", () => {
    const words = { ...quickBarMark(mark({}))!, colourOnly: true };
    expect(groupStyle([], [words])).toMatchObject({ width: false, opacity: "opacity", lineStyle: false });
  });

  it("leaves out locked marks and pictures", () => {
    const picture = mark({ image: {} as AnnotationStroke["image"] });
    expect(groupStyle([picture, shape("rect"), shape("rect", { widthPx: 9, locked: true })])!.look.mixed?.width).toBeFalsy();
    expect(groupStyle([picture, picture])).toBeNull();
  });
});

describe("a write of the colour picker to several marks", () => {
  const shown = { color: "#ff0000", opacity: 1, fillColor: "none" };
  it("drops the half the user left alone, so marks that differ keep it", () => {
    expect(groupPaintChange({ color: "#FF0000", opacity: 0.5 }, shown, "preview")).toEqual({ opacity: 0.5 });
    expect(groupPaintChange({ color: "#00FF00", opacity: 1 }, shown, undefined)).toEqual({ color: "#00ff00" });
  });
  it("makes them all the shown colour when it is clicked", () => {
    expect(groupPaintChange({ color: "#ff0000", opacity: 1 }, shown, undefined)).toEqual({ color: "#ff0000" });
  });
  it("writes nothing for a drag that ends where it began", () => {
    expect(groupPaintChange({ color: "#ff0000", opacity: 1 }, shown, "commit")).toBeNull();
  });
});
