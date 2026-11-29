import { describe, expect, it } from "vitest";
import { SUITE_DRAW_ORDER, arrangeDrawTools, placeRuler, rulerGroup } from "./suite-tool-groups";

const ids = (list: readonly { id: string }[]) => list.map((tool) => tool.id);

describe("suite tool groups (Nightly suite-match)", () => {
  it("follows Survey's Draw order", () => {
    expect(SUITE_DRAW_ORDER).toEqual(["pen", "highlighter", "eraser", "tape", "laser"]);
  });

  it("flag off: hands the list back untouched", () => {
    const tools = [{ id: "laser" }, { id: "eraser" }, { id: "pen" }, { id: "ruler" }];
    expect(arrangeDrawTools(tools)).toBe(tools);
    expect(arrangeDrawTools(tools, { suiteMatch: false })).toBe(tools);
  });

  it("flag on: Pen, Highlighter, Eraser, then Tape and Laser; the Ruler leaves Draw", () => {
    const tools = [
      { id: "laser" },
      { id: "ruler" },
      { id: "eraser" },
      { id: "tape" },
      { id: "highlighter" },
      { id: "pen" },
    ];
    const arranged = arrangeDrawTools(tools, { suiteMatch: true });
    expect(ids(arranged)).toEqual(["pen", "highlighter", "eraser", "tape", "laser"]);
    expect(arranged[0]).toBe(tools[5]);
    expect(ids(tools)).toEqual(["laser", "ruler", "eraser", "tape", "highlighter", "pen"]);
  });

  it("flag on: only reorders what is there and keeps unknown tools after, in order", () => {
    const arranged = arrangeDrawTools(
      [{ id: "other-b" }, { id: "eraser" }, { id: "other-a" }, { id: "pen" }],
      { suiteMatch: true },
    );
    expect(ids(arranged)).toEqual(["pen", "eraser", "other-b", "other-a"]);
    expect(ids(arrangeDrawTools([{ id: "pen" }, { id: "highlighter" }, { id: "eraser" }], { suiteMatch: true }))).toEqual([
      "pen",
      "highlighter",
      "eraser",
    ]);
  });

  it("puts the Ruler last in Measure, or after a named tool, once", () => {
    const measure = [{ id: "measure-length" }, { id: "measure-area" }, { id: "measure-scale" }];
    expect(ids(placeRuler(measure, { id: "ruler" }))).toEqual([
      "measure-length",
      "measure-area",
      "measure-scale",
      "ruler",
    ]);
    expect(ids(placeRuler(measure, { id: "ruler" }, "measure-length"))).toEqual([
      "measure-length",
      "ruler",
      "measure-area",
      "measure-scale",
    ]);
    expect(ids(placeRuler(measure, { id: "ruler" }, "missing"))).toEqual([
      "measure-length",
      "measure-area",
      "measure-scale",
      "ruler",
    ]);
    const withRuler = [...measure, { id: "ruler" }];
    expect(placeRuler(withRuler, { id: "ruler" })).toBe(withRuler);
    expect(placeRuler(measure, null)).toBe(measure);
  });

  it("the Ruler sits on the rail with the flag off, in Measure with it on", () => {
    expect(rulerGroup()).toBe("rail");
    expect(rulerGroup({ suiteMatch: true })).toBe("measure");
  });
});
