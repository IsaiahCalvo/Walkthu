import { describe, expect, it } from "vitest";
import { capturePage, nodeEdits, nodeFieldWriter, noteSwitch, pageFieldTarget } from "./captureEditing";

describe("mobile capture context", () => {
  const a = { id: "A7", floor_id: "A", page_index: 6, deleted_at: null };
  const b = { id: "B1", floor_id: "B", page_index: 0, deleted_at: null };
  const nodes = [a, b, { ...b, id:"removed", page_index:9, deleted_at:"2026-01-01" }];
  it("a change of floor cannot target the hidden node or offer its pages", () => {
    expect(capturePage(nodes, "A", 6, 1, a.id).selectedNode).toBe(a);
    expect(capturePage(nodes, "B", 0, 1, a.id)).toEqual({
      pageCount:1, pageNodes:[b], otherPageNodes:0, selectedNode:null,
    });
  });
  it("changes of page drop the old selection and count only this floor", () => {
    expect(capturePage(nodes, "A", 1, 2, a.id)).toEqual({
      pageCount:7, pageNodes:[], otherPageNodes:1, selectedNode:null,
    });
  });
  it("keeps offline floorless nodes and plan pages with no nodes", () => {
    const legacy = {...a, floor_id:null};
    expect(capturePage([legacy], "B", 6, 10, a.id)).toMatchObject({pageCount:10, selectedNode:legacy});
    expect(capturePage([], null, 0, 0, null).pageCount).toBe(1);
  });
  it("never replaces a draft by tapping its row again, or while saving", () => {
    expect(noteSwitch("a","a","edit","old",false)).toBe("stay");
    expect(noteSwitch("a","b","edit","old",true)).toBe("stay");
  });
  it("requires confirmation when abandoning a new, changed or cleared note", () => {
    expect(noteSwitch(null,"b","new","",false)).toBe("confirm");
    expect(noteSwitch("a","b","edit","old",false)).toBe("confirm");
    expect(noteSwitch("a",null,"","old",false)).toBe("confirm");
    expect(noteSwitch("a","b","old","old",false)).toBe("switch");
  });
  it("validates tags and saves only edited fields", () => {
    const saved = {title:"B1",location:null};
    expect(nodeEdits(saved," B1 "," ")).toEqual({});
    expect(nodeEdits(saved," B2 "," 102 ")).toEqual({title:"B2",location:"102"});
    expect(nodeEdits({...saved,location:"101"},"B1","")).toEqual({location:null});
    expect(()=>nodeEdits(saved," ","")).toThrow("tag");
    expect(()=>nodeEdits(saved,"T".repeat(201),"")).toThrow("200");
    expect(nodeEdits(saved,"T".repeat(200),"").title).toHaveLength(200);
  });
});

describe("editing a node with slow local storage", () => {
  it("coalesces blur and submit, and saves a revert made while the first change is pending", async () => {
    const save = nodeFieldWriter({ title: "A", location: null });
    const writes: unknown[] = [];
    let finish!: () => void;
    const delayed = new Promise<void>(resolve => { finish = resolve; });
    async function write(changes: unknown) { writes.push(changes); await delayed; }
    const fail = () => { throw new Error("Unexpected failure"); };
    const blur = save("B", "102", write, fail);
    expect(save("B", "102", write, fail)).toBe(blur);
    const done = save("A", "", write, fail);
    await Promise.resolve();
    expect(writes).toEqual([{ title: "B", location: "102" }]);
    finish();
    expect(await done).toBe(true);
    expect(writes).toEqual([{ title: "B", location: "102" }, { title: "A", location: null }]);
  });
  it("keeps the previous values after a rejected write so a retry still saves", async () => {
    const save = nodeFieldWriter({ title: "A", location: null });
    const errors: unknown[] = [];
    const writes: unknown[] = [];
    const onError = (error: unknown) => errors.push(error);
    expect(await save("B", "", async () => { throw new Error("Full"); }, onError)).toBe(false);
    expect(errors).toHaveLength(1);
    expect(await save("B", "", async changes => { writes.push(changes); }, onError)).toBe(true);
    expect(writes).toEqual([{ title: "B" }]);
  });
});

describe("pageFieldTarget", () => {
  it("goes to a typed page in range and ignores stray characters", () => {
    expect(pageFieldTarget("3", 5, 0)).toBe(2);
    expect(pageFieldTarget(" 4.", 5, 0)).toBe(3);
  });
  it("stays put for empty, out of range or current pages", () => {
    expect(pageFieldTarget("", 5, 0)).toBeNull();
    expect(pageFieldTarget("0", 5, 0)).toBeNull();
    expect(pageFieldTarget("6", 5, 0)).toBeNull();
    expect(pageFieldTarget("1", 5, 0)).toBeNull();
  });
});
