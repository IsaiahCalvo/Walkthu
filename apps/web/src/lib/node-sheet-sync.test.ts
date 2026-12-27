import { describe, expect, it } from "vitest";
import {
  appSheetRows,
  noteIsPlain,
  planSheetSync,
  plainTextToNoteDoc,
  readSheetRows,
  SHEET_COLUMNS,
  sheetMatches,
  withoutFailedWrites,
  type AppSheetRow,
} from "./node-sheet-sync";

function appRow(id: string, values: Partial<AppSheetRow> = {}): AppSheetRow {
  return {
    id,
    title: `Camera ${id}`,
    category: "Camera",
    plan: "Level 1",
    page: "1",
    building: "",
    wing: "",
    floor: "",
    location: "",
    notes: "",
    ...values,
  };
}

/** A workbook table: the header row, then rows by column name. */
function table(rows: Partial<Record<(typeof SHEET_COLUMNS)[number], string>>[]) {
  return [[...SHEET_COLUMNS], ...rows.map((row) => SHEET_COLUMNS.map((column) => row[column] ?? ""))];
}

describe("planSheetSync", () => {
  it("a new workbook is Walkthru's list, and its baseline is what it wrote", () => {
    const plan = planSheetSync({ app: [appRow("a", { location: "Lobby" })], sheet: null, baseline: {} });
    expect(plan.writes).toEqual([]);
    expect(plan.rows).toEqual([["a", "Camera a", "Camera", "Level 1", "1", "", "", "", "Lobby", ""]]);
    expect(plan.nextBaseline).toEqual({ a: { title: "Camera a", category: "Camera", location: "Lobby", notes: "" } });
  });

  it("brings in a cell changed only in Excel and keeps one changed only in Walkthru", () => {
    const baseline = { a: { title: "Camera a", location: "Lobby", notes: "" } };
    const sheet = readSheetRows(table([{ "Walkthru id": "a", Node: "C-1-01", Location: "Lobby", Notes: "" }]));
    const plan = planSheetSync({ app: [appRow("a", { location: "Front desk" })], sheet, baseline });
    expect(plan.writes).toEqual([{ nodeId: "a", field: "title", value: "C-1-01" }]);
    expect(plan.rows[0][1]).toBe("C-1-01");
    expect(plan.rows[0][8]).toBe("Front desk");
    expect(plan.clashes).toEqual([]);
  });

  it("a cell changed on both sides keeps Walkthru's value and says so", () => {
    const baseline = { a: { title: "Camera a", location: "", notes: "" } };
    const sheet = readSheetRows(table([{ "Walkthru id": "a", Node: "From Excel" }]));
    const plan = planSheetSync({ app: [appRow("a", { title: "From Walkthru" })], sheet, baseline });
    expect(plan.writes).toEqual([]);
    expect(plan.clashes).toEqual([{ nodeId: "a", field: "title", walkthru: "From Walkthru", excel: "From Excel" }]);
    expect(plan.rows[0][1]).toBe("From Walkthru");
  });

  it("read-only columns and locked or switched-off fields always come from Walkthru", () => {
    const baseline = { a: { title: "Camera a", location: "", notes: "Drawn" } };
    const sheet = readSheetRows(
      table([{ "Walkthru id": "a", Node: "Camera a", Category: "Door", Location: "Roof", Notes: "Typed over" }]),
    );
    const plan = planSheetSync({
      app: [appRow("a", { notes: "Drawn", locked: ["notes"] })],
      sheet,
      baseline,
      editable: ["title", "notes"],
    });
    expect(plan.writes).toEqual([]);
    expect(plan.rows[0][2]).toBe("Camera");
    expect(plan.rows[0][8]).toBe("");
    expect(plan.rows[0][9]).toBe("Drawn");
  });

  it("finds columns by header after someone moves them, and ignores spaces and line-break kinds", () => {
    const baseline = { a: { title: "Camera a", location: "", notes: "One\nTwo" } };
    const sheet = readSheetRows([
      ["Notes", "Node", "Walkthru id"],
      ["One\r\nTwo ", " Camera a", "a"],
    ]);
    const plan = planSheetSync({ app: [appRow("a", { notes: "One\nTwo" })], sheet, baseline });
    expect(plan.writes).toEqual([]);
  });

  it("keeps rows typed in Excel, drops nodes deleted in Walkthru, and never makes a node", () => {
    const baseline = {
      a: { title: "Camera a", location: "", notes: "" },
      gone: { title: "Old", location: "", notes: "" },
    };
    const sheet = readSheetRows(
      table([
        { "Walkthru id": "a", Node: "Camera a" },
        { "Walkthru id": "gone", Node: "Old" },
        { Node: "Typed in Excel", Notes: "spare" },
        { "Walkthru id": "a", Node: "A copied row" },
      ]),
    );
    const plan = planSheetSync({ app: [appRow("a")], sheet, baseline });
    expect(plan.rows.map((r) => r[0])).toEqual(["a"]);
    expect(plan.keptRows.map((r) => [r[0], r[1]])).toEqual([
      ["", "Typed in Excel"],
      ["", "A copied row"],
    ]);
    expect(plan.nextBaseline).toEqual({ a: { title: "Camera a", category: "Camera", location: "", notes: "" } });
  });

  it("a node added since the last sync has no baseline, so Walkthru's values go in", () => {
    const sheet = readSheetRows(table([{ "Walkthru id": "b", Node: "Typed" }]));
    const plan = planSheetSync({ app: [appRow("b")], sheet, baseline: {} });
    expect(plan.writes).toEqual([]);
    expect(plan.rows[0][1]).toBe("Camera b");
  });

  it("with the id column gone, nothing comes in", () => {
    expect(readSheetRows([["Node"], ["Camera a"]])).toBeNull();
  });

  it("a refused write goes back to Walkthru's value in the workbook and the baseline", () => {
    const app = [appRow("a")];
    const baseline = { a: { title: "Camera a", location: "", notes: "" } };
    const sheet = readSheetRows(table([{ "Walkthru id": "a", Node: "Camera a", Location: "x".repeat(500) }]));
    const plan = planSheetSync({ app, sheet, baseline });
    expect(plan.writes).toHaveLength(1);
    const settled = withoutFailedWrites(app, plan, plan.writes);
    expect(settled.writes).toEqual([]);
    expect(settled.rows[0][8]).toBe("");
    expect(settled.nextBaseline.a.location).toBe("");
  });
});

describe("notes", () => {
  it("only typed words in paragraphs can change in Excel", () => {
    const doc = (content: unknown[]) => JSON.stringify({ type: "doc", content });
    const para = (text: string, marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
    expect(noteIsPlain(undefined)).toBe(true);
    expect(noteIsPlain({ text: "plain old text", input_kind: "typed" })).toBe(true);
    expect(noteIsPlain({ text: doc([para("a"), { type: "paragraph" }]), input_kind: "typed" })).toBe(true);
    expect(noteIsPlain({ text: doc([para("a", [{ type: "bold" }])]), input_kind: "typed" })).toBe(false);
    expect(noteIsPlain({ text: doc([{ type: "bulletList", content: [] }]), input_kind: "typed" })).toBe(false);
    expect(noteIsPlain({ text: doc([para("a")]), input_kind: "freehand" })).toBe(false);
  });

  it("plain text becomes one paragraph per line", () => {
    expect(JSON.parse(plainTextToNoteDoc("One\n\nTwo"))).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "One" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "Two" }] },
      ],
    });
  });

  it("a formatted note shows in the workbook but is locked", () => {
    const rows = appSheetRows({
      floors: [{ id: "f", name: "Level 1", level_index: 0, active_asset_id: null, floor_assets: [] }],
      nodeTypes: [],
      nodes: [{ id: "n", floor_id: "f", title: "Cam", pageIndex: 0, xPct: 0, yPct: 0, updated_at: "" }],
      nodeNotes: {
        n: {
          id: "note",
          node_id: "n",
          floor_id: null,
          walkthrough_id: "w",
          input_kind: "typed",
          updated_at: "",
          text: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi", marks: [{ type: "bold" }] }] }] }),
        },
      },
    });
    expect(rows[0]).toMatchObject({ notes: "Hi", locked: ["notes"], plan: "Level 1", page: "1" });
  });
});

it("numbers an added page by its spot and leaves out a Node on a deleted page", () => {
  const node = (id: string, pageIndex: number) => ({ id, floor_id: "f", title: id, pageIndex, xPct: 0, yPct: 0, updated_at: "" });
  const page = (pageIndex: number, hidden?: true) => ({ floorId: "f", assetId: "a", pageIndex, ...(hidden ? { hidden } : {}) });
  const rows = appSheetRows({
    floors: [{ id: "f", name: "Level 1", level_index: 0, active_asset_id: "a", floor_assets: [] }],
    nodeTypes: [],
    nodes: [node("last", 1), node("gone", 2), node("added", 1000001), node("first", 0)],
    nodeNotes: {},
    pageOrder: [page(0), page(1000001), page(2, true), page(1)],
  });
  expect(rows.map((row) => [row.id, row.page])).toEqual([["first", "1"], ["added", "2"], ["last", "3"]]);
});

describe("sheetMatches", () => {
  const header = [...SHEET_COLUMNS];
  const row = ["n1", "Camera 1", "", "Level 1", "1", "", "", "", "", ""];
  it("is true only when the workbook already holds what a sync would write", () => {
    expect(sheetMatches([header, row], [row])).toBe(true);
    expect(sheetMatches([header, row, []], [row])).toBe(true);
    expect(sheetMatches([header, [...row.slice(0, 1), "C-1-01", ...row.slice(2)]], [row])).toBe(false);
    expect(sheetMatches([header], [row])).toBe(false);
    expect(sheetMatches([[...header].reverse(), row], [row])).toBe(false);
    // Someone's own columns after Walkthru's are theirs.
    expect(sheetMatches([[...header, "Mine"], [...row, "125"]], [row])).toBe(true);
    expect(sheetMatches(null, [row])).toBe(false);
  });
});

it("brings in a category edit only after the workbook has a category baseline", () => {
  const app = [appRow("a")];
  const sheet = readSheetRows(table([{ "Walkthru id": "a", Node: "Camera a", Category: "Door" }]));
  const baseline = { a: { title: "Camera a", location: "", notes: "" } };
  expect(planSheetSync({ app, sheet, baseline }).writes).toEqual([]);
  expect(planSheetSync({ app, sheet, baseline: { a: { ...baseline.a, category: "Camera" } } }).writes)
    .toEqual([{ nodeId: "a", field: "category", value: "Door" }]);
});
