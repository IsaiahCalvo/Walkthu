import { describe, expect, it } from "vitest";
import type { NotesEngineState } from "@walkthrough/notes-engine";
import { NOTES_COLOR_GRID, NOTES_PRIMARY_TOOLS, notesColorSwatch, notesColumnWidths, notesHexToHsv, notesHsvToHex, notesListChoices, notesListPressed, notesNormalizeHex, notesSizeChoices, notesStyleAvailable, notesToolChoices } from "./notes-toolbar-model";

function state(capabilities: Partial<NotesEngineState["capabilities"]> = {}): NotesEngineState {
  return {
    mode: "canvas", tool: "select", subTool: null, selectionKind: "none", canUndo: false, canRedo: false, zoom: 1, readOnly: false,
    style: { color: "#ff0000", width: 3, opacity: 1, fillColor: "#ffffff", fillOpacity: 0, lineStyle: "solid", arrowhead: "solid", arrowEnds: "end", eraserMode: "whole", eraserSize: 16, bold: false, italic: false, underline: false, strike: false },
    capabilities: { tools: {}, commands: {}, partialErase: false, media: false, ...capabilities },
  };
}

describe("Notes toolbar capability projection", () => {
  it("keeps only explicitly available native choices, including the real Arrow tool", () => {
    const model = state({ tools: { rectangle: true, ellipse: false, polygon: true, arrow: true } });
    expect(notesToolChoices(model, "shapes").map(choice => choice.id)).toEqual(["rectangle", "polygon", "arrow"]);
    expect(notesToolChoices(model, "draw")).toEqual([]);
  });

  it("uses native list-tool capabilities for the single placement or type-change path", () => {
    const model = state({ tools: { bullet: true, number: false }, commands: { "list-bullet": false, "list-number": true, "list-check": true } });
    expect(notesListChoices(model).map(choice => choice.id)).toEqual(["bullet"]);
  });

  it("retains five primary tools while making text and table insertion secondary", () => {
    expect(NOTES_PRIMARY_TOOLS.map(tool => tool.id)).toEqual(["select", "pan", "text", "shapes", "draw"]);
    expect(notesToolChoices(state({ tools: { check: true, "text-box": true, body: true, title: true, inline: true }, commands: { "list-check": true } }), "text").map(choice => choice.id)).toEqual(["check", "text-box"]);
    expect(notesToolChoices(state({ tools: { check: true }, commands: { "list-check": false } }), "text")).toEqual([]);
    expect(notesToolChoices(state({ commands: { "table-insert": true } }), "table")).toEqual([]);
    expect(notesToolChoices(state({ tools: { inline: true } }), "table")).toEqual([]);
  });

  it("filters unsupported native style fields when the runtime supplies a map", () => {
    const model = state({ styles: { color: true, width: true, fillOpacity: false } });
    expect(notesStyleAvailable(model, "color")).toBe(true);
    expect(notesStyleAvailable(model, "fillOpacity")).toBe(false);
    expect(notesStyleAvailable(model, "arrowhead")).toBe(false);
  });

  it("uses the actual selected list kind after history changes instead of a stale armed tool", () => {
    const model = { ...state(), tool: "text" as const, subTool: "check" as const, textKind: "number" as const };
    expect(notesListPressed(model, "number")).toBe(true);
    expect(notesListPressed(model, "check")).toBe(false);
    expect(notesListPressed({ ...model, textKind: "body" }, "check")).toBe(false);
    expect(notesListPressed({ ...model, textKind: undefined }, "check")).toBe(true);
  });
});

describe("Notes width menu", () => {
  it("keeps a selected fractional table width and refuses unsupported geometry", () => {
    expect(notesColumnWidths(123.5)).toContain(123.5);
    expect(notesColumnWidths(24)[0]).toBe(24);
    expect(notesColumnWidths(10_000).at(-1)).toBe(10_000);
    for (const width of [undefined, NaN, Infinity, -1, 23, 10_001]) expect(notesColumnWidths(width)).toEqual([]);
  });

  it("preserves a current fractional width alongside ordered presets", () => {
    expect(notesSizeChoices(2.5, [3, 1, 2, 3], 50)).toEqual([1, 2, 2.5, 3]);
  });

  it("rejects invalid sizes without converting them into a selectable preset", () => {
    expect(notesSizeChoices(Number.NaN, [0, -1, 1, Infinity, 100], 50)).toEqual([1]);
    expect(notesSizeChoices(100, [1, 2], 50)).toEqual([1, 2]);
  });
});

describe("Survey picker color math", () => {
  it("round trips arbitrary ink colors and achromatic values through HSV", () => {
    for (const color of ["#ff0000", "#0000ff", "#000000", "#ffffff", "#f08a6c", "#888888", "#01fe97"]) {
      expect(notesHsvToHex(notesHexToHsv(color))).toBe(color);
    }
    expect(notesHsvToHex({ h: 360, s: 100, v: 100 })).toBe("#ff0000");
  });

  it("uses the approved six-row, eight-column grid with a grey column", () => {
    expect(NOTES_COLOR_GRID).toHaveLength(48);
    expect([7, 15, 23, 31, 39, 47].map(index => NOTES_COLOR_GRID[index])).toEqual(["#ffffff", "#cccccc", "#999999", "#737373", "#404040", "#141414"]);
    expect(NOTES_COLOR_GRID.every(color => /^#[0-9a-f]{6}$/.test(color))).toBe(true);
  });

  it("accepts short or full hex without accepting malformed input", () => {
    expect(notesNormalizeHex("#F8A")).toBe("#ff88aa");
    expect(notesNormalizeHex(" f08a6c ")).toBe("#f08a6c");
    expect(notesNormalizeHex("#z08a6c")).toBeNull();
    expect(notesNormalizeHex("#12")).toBeNull();
  });

  it("keeps selected black rings visible and uses dark checks on light colors", () => {
    expect(notesColorSwatch("#000000")).toEqual({ ring: "#d7dce5", check: "#ffffff", hairline: true });
    expect(notesColorSwatch("#ffff00")).toEqual({ ring: "#ffff00", check: "#0b0d12", hairline: false });
    expect(notesColorSwatch("#ff0000").ring).toBe("#ff0000");
  });
});
