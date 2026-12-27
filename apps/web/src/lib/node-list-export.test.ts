import { describe, expect, it } from "vitest";
import {
  buildNodeListCsv,
  buildNodeListRows,
  csvCell,
  formatClock,
  nodeListFileName,
  readableTime,
  noteToPlainText,
  type NodeListInput,
} from "./node-list-export";

function input(overrides: Partial<NodeListInput> = {}): NodeListInput {
  return {
    floors: [
      { id: "f2", name: "Level 2", level_index: 1, active_asset_id: null, floor_assets: [] },
      { id: "f1", name: "Level 1", level_index: 0, active_asset_id: null, floor_assets: [] },
    ],
    nodes: [
      { id: "n2", floor_id: "f2", nodeTypeId: "t1", title: "Camera 2", pageIndex: 0, xPct: 0.5, yPct: 0.25, updated_at: "" },
      { id: "n1", floor_id: "f1", nodeTypeId: "t1", title: "Camera 1", pageIndex: 1, xPct: 0.123, yPct: 0.9, updated_at: "" },
      { id: "n3", floor_id: "f1", nodeTypeId: null, title: "Door", pageIndex: 0, xPct: 0, yPct: 0, updated_at: "" },
    ],
    nodeTypes: [{ id: "t1", name: "Camera" } as NodeListInput["nodeTypes"][number]],
    nodeMedia: {
      n1: [
        { id: "m1", kind: "photo", node_id: "n1", captured_at_ms: 0, storage_path: "a" },
        { id: "m2", kind: "photo", node_id: "n1", captured_at_ms: 0, storage_path: "b" },
        { id: "m3", kind: "video", node_id: "n1", captured_at_ms: 0, storage_path: "c" },
      ],
    },
    nodeAudio: { n1: [{ id: "a1", kind: "audio", node_id: "n1", captured_at_ms: 0, storage_path: "d" }] },
    nodeNotes: {
      n1: {
        id: "note",
        node_id: "n1",
        floor_id: null,
        walkthrough_id: "w",
        input_kind: "text",
        updated_at: "",
        text: JSON.stringify({
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Mount " }, { type: "text", text: "outside" }] },
            { type: "paragraph", content: [{ type: "text", text: "Needs PoE" }] },
          ],
        }),
      },
    },
    audioRanges: [
      { id: "r1", recording_id: "rec", node_id: "n1", start_ms: 65_000, end_ms: 80_000, duration_ms: 15_000 },
      { id: "r2", recording_id: "rec", node_id: "n1", start_ms: 3_700_000, end_ms: null, duration_ms: 5_000 },
    ],
    transcriptCues: [
      { start_ms: 60_000, end_ms: 66_000, text: "This one goes" },
      { start_ms: 66_000, end_ms: 70_000, text: "on the wall." },
      { start_ms: 90_000, end_ms: 95_000, text: "Unrelated." },
    ],
    ...overrides,
  };
}

describe("buildNodeListRows", () => {
  it("orders by floor level, then page, then name", () => {
    expect(buildNodeListRows(input()).map((row) => row[0])).toEqual([
      "Door",
      "Camera 1",
      "Camera 2",
    ]);
  });

  it("puts numbered names on one page in number order, whatever order they came in", () => {
    const names = buildNodeListRows(
      input({
        nodes: ["Node 10", "Node 2", "node 1", "C-1-02"].map((title, i) => ({
          id: `x${i}`,
          floor_id: "f1",
          nodeTypeId: null,
          title,
          pageIndex: 0,
          xPct: 0,
          yPct: 0,
          updated_at: "",
        })),
      }),
    ).map((row) => row[0]);
    expect(names).toEqual(["C-1-02", "node 1", "Node 2", "Node 10"]);
  });

  it("fills type, place, notes, media and what was said", () => {
    const camera1 = buildNodeListRows(input())[1];
    expect(camera1).toEqual([
      "Camera 1",
      "Camera",
      "Level 1",
      "2",
      "",
      "",
      "",
      "",
      "12.3",
      "90.0",
      "Mount outside\nNeeds PoE",
      "2",
      "1",
      "1",
      "1:05–1:20; 1:01:40–1:01:45",
      "This one goes on the wall.",
      "",
    ]);
  });

  it("carries Building, Wing, Floor and Location when the suite fields loaded", () => {
    const base = input();
    const rows = buildNodeListRows({
      ...base,
      nodes: base.nodes.map((node) =>
        node.title === "Camera 1"
          ? { ...node, building: "HP 20", wing: "East", floorLabel: "Level 2", location: "Lobby" }
          : node,
      ),
    });
    expect(rows[1]?.slice(4, 8)).toEqual(["HP 20", "East", "Level 2", "Lobby"]);
  });

  it("leaves empty cells for a bare node", () => {
    const door = buildNodeListRows(input())[0];
    expect(door.slice(10)).toEqual(["", "0", "0", "0", "", "", ""]);
  });

  it("tells Updated in the reader's own time, or in UTC and says so (KAL-1005)", () => {
    expect(readableTime("2026-12-24T07:37:05.952503+00:00", "America/New_York")).toBe("2026-12-24 02:37");
    expect(readableTime("2026-12-24T07:37:05.952503+00:00")).toBe("2026-12-24 07:37 UTC");
    expect(readableTime("2026-12-24T07:37:05.952503+00:00", "Nowhere/At all")).toBe("2026-12-24 07:37 UTC");
    expect(readableTime("")).toBe("");
  });

  it("uses the renamed walkthroughName in the Plan column for a single-floor walk (#376)", () => {
    const singleFloor = buildNodeListRows(
      input({
        walkthroughName: "Zorvel long name test",
        floors: [
          { id: "f1", name: "Pass14 Delete QA", level_index: 0, active_asset_id: null, floor_assets: [] },
        ],
        nodes: [
          { id: "n1", floor_id: "f1", nodeTypeId: null, title: "Door", pageIndex: 0, xPct: 0.2, yPct: 0.3, updated_at: "" },
        ],
      }),
    );
    expect(singleFloor[0]?.[2]).toBe("Zorvel long name test");

    const multiFloor = buildNodeListRows(
      input({ walkthroughName: "Renamed Campus" }),
    );
    expect(multiFloor[0]?.[2]).toBe("Level 1");
    expect(multiFloor[2]?.[2]).toBe("Level 2");
  });
});

describe("csv helpers", () => {
  it("quotes and defuses formulas", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("plain")).toBe("plain");
  });

  it("writes a BOM, a header and CRLF rows", () => {
    const csv = buildNodeListCsv(input());
    expect(csv.startsWith("﻿Node,Category,Plan,Page")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(5);
  });

  it("reads plain-text notes too", () => {
    expect(noteToPlainText({ text: "just text" })).toBe("just text");
    expect(noteToPlainText({ text: null })).toBe("");
  });

  it("keeps a note's lists, line breaks and tables readable", () => {
    const p = (...content: unknown[]) => ({ type: "paragraph", content });
    const t = (text: string) => ({ type: "text", text });
    const list = (type: string, attrs: object, items: unknown[][], item = "listItem") =>
      ({ type, attrs, content: items.map((content) => ({ type: item, content })) });
    const doc = { type: "doc", content: [
      p(t("one"), { type: "hardBreak" }, t("two")),
      list("bulletList", { listStyle: "disc" }, [[p(t("a")), list("orderedList", { listStyle: "lower-roman" }, [[p(t("x"))], [p(t("y"))]])]]),
      list("orderedList", { start: 3, listStyle: "upper-alpha" }, [[p(t("c"))], [p(t("d"))]]),
      { type: "taskList", content: [
        { type: "taskItem", attrs: { checked: true }, content: [p(t("done"))] },
        { type: "taskItem", attrs: { checked: false }, content: [p(t("to do"))] },
      ] },
      { type: "table", content: [{ type: "tableRow", content: [
        { type: "tableHeader", content: [p(t("h1"))] }, { type: "tableCell", content: [p(t("h2")), p(t("more"))] },
      ] }] },
    ] };
    expect(noteToPlainText({ text: JSON.stringify(doc) }).split("\n")).toEqual([
      "one", "two", "• a", "   i. x", "   ii. y", "C. c", "D. d", "[x] done", "[ ] to do", "h1 | h2 more",
    ]);
  });

  it("formats clocks and file names", () => {
    expect(formatClock(5_000)).toBe("0:05");
    expect(formatClock(3_725_000)).toBe("1:02:05");
    expect(nodeListFileName('A/B: "West"')).toBe("A B West - nodes.csv");
  });
});
