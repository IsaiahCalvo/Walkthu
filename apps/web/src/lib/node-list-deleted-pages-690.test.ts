// Walkthru #690 (Grok, Nightly f413fdb): after Delete page, the node list
// still had the deleted page's Node, with Page 1000002 (an added page's inside
// number). Rows on a deleted page are now left out, and Page is the page's
// spot in the Pages panel, as the Plot file already does.
import { describe, expect, it } from "vitest";
import { buildNodeListCsv, buildNodeListRows, nodeListPageNumbers, type NodeListInput } from "./node-list-export";
import type { PageOrderReference } from "./page-order";

const FLOOR = "10000000-0000-0000-0000-000000000002";
const ASSET = "10000000-0000-0000-0000-000000000003";
const BLANK = 1_000_002;

function node(id: string, title: string, pageIndex: number) {
  return {
    id,
    floor_id: FLOOR,
    title,
    pageIndex,
    xPct: 0.5,
    yPct: 0.5,
    nodeTypeId: null,
  } as unknown as NodeListInput["nodes"][number];
}

function input(pageOrder?: PageOrderReference[]): NodeListInput {
  return {
    walkthroughName: "Edge walk",
    floors: [{ id: FLOOR, name: "Plan", level_index: 0, active_asset_id: ASSET, floor_assets: [] }],
    nodes: [node("a", "Node 1", 0), node("b", "Node 2", BLANK), node("c", "Node 3", 1)],
    nodeTypes: [],
    nodeMedia: {},
    nodeAudio: {},
    nodeNotes: {},
    audioRanges: [],
    transcriptCues: [],
    pageOrder,
  };
}

const page = (pageIndex: number, extra: Partial<PageOrderReference> = {}): PageOrderReference => ({
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex,
  ...extra,
});
const blank = (extra: Partial<PageOrderReference> = {}) => page(BLANK, { sourcePageIndex: 0, blank: true, ...extra });
const pages = (rows: string[][]) => rows.map((row) => [row[0], row[3]]);

describe("node list after Delete page (#690)", () => {
  it("numbers an added page by its spot, not its inside number", () => {
    const rows = buildNodeListRows(input([page(0), blank(), page(1)]));
    expect(pages(rows)).toEqual([
      ["Node 1", "1"],
      ["Node 2", "2"],
      ["Node 3", "3"],
    ]);
  });

  it("leaves out the Node on a deleted page and renumbers the pages after it", () => {
    const rows = buildNodeListRows(input([page(0), page(1), blank({ hidden: true })]));
    expect(pages(rows)).toEqual([
      ["Node 1", "1"],
      ["Node 3", "2"],
    ]);
    expect(buildNodeListCsv(input([page(0), page(1), blank({ hidden: true })]))).not.toContain("Node 2");
  });

  it("brings the row back when Undo shows the page again", () => {
    const rows = buildNodeListRows(input([page(0), blank(), page(1)]));
    expect(rows.map((row) => row[0])).toContain("Node 2");
  });

  it("deleting a page of the file leaves its Node out too", () => {
    const rows = buildNodeListRows(input([page(1), blank(), page(0, { hidden: true })]));
    expect(pages(rows)).toEqual([
      ["Node 3", "1"],
      ["Node 2", "2"],
    ]);
  });

  it("ignores a list made for the plan's older file", () => {
    const old = "10000000-0000-0000-0000-000000000099";
    const rows = buildNodeListRows(input([page(0, { assetId: old, hidden: true }), page(1, { assetId: old })]));
    expect(pages(rows)).toEqual([
      ["Node 1", "1"],
      ["Node 3", "2"],
      ["Node 2", String(BLANK + 1)],
    ]);
  });

  it("keeps file page numbers when the walk has no page list", () => {
    expect(pages(buildNodeListRows(input()))).toEqual([
      ["Node 1", "1"],
      ["Node 3", "2"],
      ["Node 2", String(BLANK + 1)],
    ]);
  });

  it("matches ids whatever their case", () => {
    const numbers = nodeListPageNumbers(
      [{ id: FLOOR.toUpperCase(), active_asset_id: ASSET.toUpperCase() }],
      [page(0, { hidden: true }), page(1)],
    );
    expect(numbers.get(`${FLOOR}:0`)).toBeNull();
    expect(numbers.get(`${FLOOR}:1`)).toBe(1);
  });

  it("the download passes the walk's page list", async () => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const route = readFileSync(
      path.resolve(__dirname, "../app/api/walkthroughs/[id]/node-list/route.ts"),
      "utf8",
    );
    expect(route).toContain("pageOrder: details.pageOrder,");
  });
});
