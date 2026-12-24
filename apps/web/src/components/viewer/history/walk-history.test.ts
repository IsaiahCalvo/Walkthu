import { describe, expect, it } from "vitest";
import { buildHistoryFeed } from "@/vendor/survey-viewer/src/utils/historyFeed.js";
import { mergeHistoryRows, newestLifeLines, nodeIdOf, toFeedRow, type WalkHistoryRow } from "./walk-history";

const pages = new Map([["f1:0", 1], ["f1:1", 2]]);
let next = 0;
function row(patch: Partial<WalkHistoryRow>): WalkHistoryRow {
  next += 1;
  return {
    id: `r${next}`,
    actor_id: "u1",
    actor_name: "Pat Doe",
    direction: "commit",
    floor_id: "f1",
    page_index: 1,
    scopes: [],
    action_type: "create",
    annotation_type: "rect",
    item_count: 1,
    mark_ids: [`m${next}`],
    detail: null,
    label: null,
    occurred_at: new Date(Date.UTC(2026, 11, 24, 10, next)).toISOString(),
    ...patch,
  };
}

type Line = { type: string; group: { last: { verb: string; noun: string; page: number | null; status: string; glyph: string } } };
function words(patch: Partial<WalkHistoryRow>) {
  const feed = buildHistoryFeed([toFeedRow(row(patch), pages)], { now: Date.UTC(2026, 11, 24, 12) });
  const { last } = (feed.items as Line[]).find((item) => item.type === "group")!.group;
  return { said: `${last.verb} ${last.noun}`, status: last.status, page: last.page, glyph: last.glyph };
}

describe("a walk's History in Survey's words (KAL-999)", () => {
  it("says what a mark went through", () => {
    expect(words({})).toMatchObject({ said: "added a rectangle", status: "created", page: 2 });
    expect(words({ action_type: "edit", detail: "resize" })).toMatchObject({ said: "resized a rectangle", status: "edited" });
    expect(words({ action_type: "delete", annotation_type: "cloud" })).toMatchObject({ said: "deleted a cloud", status: "deleted" });
    expect(words({ action_type: "restore" })).toMatchObject({ said: "restored a rectangle", status: "restored" });
  });

  it("names a Node by its title, and a note or photo by the Node it is on", () => {
    expect(words({ annotation_type: "node", label: "Camera 1" }).said).toBe("added Node “Camera 1”");
    expect(words({ annotation_type: "node" }).said).toBe("added a Node");
    expect(words({ annotation_type: "photo", label: "Camera 1" }).said).toBe("added a photo on “Camera 1”");
    expect(words({ annotation_type: "node", item_count: 3, mark_ids: ["a", "b", "c"] }).said).toBe("added 3 Nodes");
  });

  it("reads an old undo line as the step it took back", () => {
    expect(words({ direction: "undo", action_type: "delete" }).said).toBe("undid adding a rectangle");
    expect(words({ direction: "undo", action_type: "create" }).said).toBe("undid deleting a rectangle");
  });

  it("keeps each line once, newest first", () => {
    const old = row({});
    const fresh = row({});
    const moved = { ...old, detail: "move", occurred_at: new Date(Date.UTC(2026, 11, 24, 11, 59)).toISOString() };
    expect(mergeHistoryRows([old], [fresh, moved]).map((one) => [one.id, one.detail])).toEqual([
      [old.id, "move"],
      [fresh.id, null],
    ]);
  });

  it("knows whether a mark is still gone, whatever was edited since", () => {
    const made = row({ mark_ids: ["m"] });
    const gone = row({ mark_ids: ["m"], action_type: "delete" });
    const back = row({ mark_ids: ["m"], action_type: "restore" });
    const edit = row({ mark_ids: ["m"], action_type: "edit" });
    expect(newestLifeLines([gone, made]).get("m")).toBe(gone);
    expect(newestLifeLines([edit, back, gone, made]).get("m")).toBe(back);
  });

  it("finds the Node a line is about", () => {
    expect(nodeIdOf(row({ annotation_type: "node", mark_ids: ["n1"] }))).toBe("n1");
    expect(nodeIdOf(row({ annotation_type: "note", mark_ids: ["x"], scopes: [{ nodeId: "n2" }] }))).toBe("n2");
    expect(nodeIdOf(row({}))).toBeNull();
  });
});
