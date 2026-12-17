import { describe, expect, it } from "vitest";
import type { LocalWalkthrough } from "@/storage/localDatabase";
import {
  HOME_SORTS,
  LIST_SIZES,
  NO_EXTRAS,
  NO_PROJECT,
  editedSince,
  firstSortDir,
  fmtSize,
  homeRows,
  labelCounts,
  matchesHomeSearch,
  nextSort,
  parseLabelInput,
  passesEditedRange,
  passesProjectFilter,
  projectCounts,
  relativeTime,
  rowMeta,
  sortHomeRows,
} from "./homeLibrary";
import { documentMenuItems, selectionMoreItems, NOT_OWNER_DELETE } from "./rowMenu";

const doc = (id: string, name: string, updated_at: string, extra: Partial<LocalWalkthrough> = {}): LocalWalkthrough => ({
  id, name, updated_at, address: null, status: "draft", owner_id: "me", default_floor_id: null, ...extra,
});
const a = doc("a", "Level 2 plan", "2026-12-10T10:00:00Z");
const b = doc("b", "basement", "2026-12-12T10:00:00Z", { address: "12 Main St" });
const c = doc("c", "Annex", "2026-12-01T10:00:00Z");
const extras = {
  ...NO_EXTRAS,
  labels: new Map([["a", ["Fire", "electrical"]], ["b", ["fire"]]]),
  openedAt: new Map([["c", "2026-12-15T12:00:00Z"], ["a", "2026-12-14T12:00:00Z"]]),
  createdAt: new Map([["a", "2026-11-01T00:00:00Z"], ["b", "2026-11-05T00:00:00Z"]]),
  projects: new Map([["a", { id: "p1", name: "School" }], ["c", { id: "p2", name: "Annex works" }]]),
  pages: new Map([["a", 3], ["b", 12]]),
  sizes: new Map([["b", 2_400_000]]),
};
const rows = homeRows([a, b, c], extras);
const names = (list: typeof rows) => list.map((row) => row.doc.name);

describe("Survey's sorts, sizes and words", () => {
  it("offers the same seven sorts, in Survey's order and words, and the four list sizes", () => {
    expect(HOME_SORTS.map(([, label]) => label)).toEqual(["File", "Project", "Last opened", "Created", "Last edited", "Pages", "Size"]);
    expect(LIST_SIZES.map(([, label]) => label)).toEqual(["Large list", "Medium list", "Compact list", "Tiles"]);
  });

  it("starts dates and numbers newest or biggest first, words a to z, and turns a picked sort round", () => {
    expect(firstSortDir("name")).toBe("asc");
    expect(firstSortDir("opened")).toBe("desc");
    expect(nextSort({ key: "edited", dir: "desc" }, "edited")).toEqual({ key: "edited", dir: "asc" });
    expect(nextSort({ key: "edited", dir: "desc" }, "size")).toEqual({ key: "size", dir: "desc" });
  });

  it("sorts every key, keeping documents with nothing to sort by last either way", () => {
    expect(names(sortHomeRows(rows, { key: "name", dir: "asc" }))).toEqual(["Annex", "basement", "Level 2 plan"]);
    expect(names(sortHomeRows(rows, { key: "edited", dir: "desc" }))).toEqual(["basement", "Level 2 plan", "Annex"]);
    expect(names(sortHomeRows(rows, { key: "opened", dir: "desc" }))).toEqual(["Annex", "Level 2 plan", "basement"]);
    expect(names(sortHomeRows(rows, { key: "opened", dir: "asc" }))).toEqual(["Level 2 plan", "Annex", "basement"]);
    expect(names(sortHomeRows(rows, { key: "created", dir: "desc" }))).toEqual(["basement", "Level 2 plan", "Annex"]);
    expect(names(sortHomeRows(rows, { key: "pages", dir: "desc" }))).toEqual(["basement", "Level 2 plan", "Annex"]);
    expect(names(sortHomeRows(rows, { key: "size", dir: "asc" }))).toEqual(["basement", "Annex", "Level 2 plan"]);
    expect(names(sortHomeRows(rows, { key: "project", dir: "asc" }))).toEqual(["Annex", "Level 2 plan", "basement"]);
    expect(names(sortHomeRows(rows, { key: "project", dir: "desc" }))).toEqual(["Level 2 plan", "Annex", "basement"]);
  });

  it("writes Survey's meta line: project · the sort's date or the edit date · size", () => {
    const now = Date.parse("2026-12-15T12:03:00Z");
    const [rowA, rowB, rowC] = rows;
    expect(rowMeta(rowA!, "edited", now)).toBe("School · Dec 10, 2026");
    expect(rowMeta(rowB!, "edited", now)).toMatch(/^Dec 12, 2026 · 2\.40 MB$/);
    expect(rowMeta(rowC!, "opened", now)).toBe("Annex works · Opened 3 mins ago");
    expect(rowMeta(rowB!, "opened", now)).toMatch(/^Dec 12, 2026/);
    expect(rowMeta(homeRows([doc("x", "X", "")], NO_EXTRAS)[0]!, "edited")).toBe("No details");
  });

  it("says when as Survey does and sizes in thousands", () => {
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(relativeTime(now - 20_000, now)).toBe("Just now");
    expect(relativeTime(now - 60_000, now)).toBe("1 min ago");
    expect(relativeTime(now - 2 * 3_600_000, now)).toBe("2 hours ago");
    expect(relativeTime(now - 26 * 3_600_000, now)).toBe("Yesterday");
    expect(relativeTime(now - 4 * 86_400_000, now)).toBe("4 days ago");
    expect(relativeTime(0, now)).toBe("");
    expect([fmtSize(812), fmtSize(3100), fmtSize(1_200_000), fmtSize(1_050_000_000), fmtSize(null)])
      .toEqual(["812 B", "3.1 KB", "1.20 MB", "1.05 GB", ""]);
  });
});

describe("labels and Show", () => {
  it("reads a typed list of labels as Survey does", () => {
    expect(parseLabelInput(" Fire ,fire, , electrical  rough ," + "x".repeat(50))).toEqual(["Fire", "electrical rough", "x".repeat(40)]);
  });

  it("counts each label once, any case, a to z", () => {
    expect(labelCounts(extras.labels, ["a", "b", "c"])).toEqual([{ label: "electrical", count: 1 }, { label: "Fire", count: 2 }]);
  });

  it("finds a document by its name, address or a label", () => {
    const [rowA, rowB, rowC] = rows;
    expect(matchesHomeSearch(rowB!, "main st")).toBe(true);
    expect(matchesHomeSearch(rowA!, "ELECTR")).toBe(true);
    expect(matchesHomeSearch(rowC!, "fire")).toBe(false);
    expect(matchesHomeSearch(rowC!, "  ")).toBe(true);
  });

  it("narrows by project (or none) and by when it was edited", () => {
    expect(projectCounts(rows)).toEqual([
      { key: "p2", name: "Annex works", count: 1 },
      { key: "p1", name: "School", count: 1 },
      { key: NO_PROJECT, name: "Not in a project", count: 1 },
    ]);
    expect(passesProjectFilter("p1", [])).toBe(true);
    expect(passesProjectFilter(null, [NO_PROJECT])).toBe(true);
    expect(passesProjectFilter("p1", ["p2"])).toBe(false);
    const now = Date.parse("2026-12-15T12:00:00Z");
    expect(editedSince("any", now)).toBe(0);
    expect(passesEditedRange(Date.parse("2026-12-10T10:00:00Z"), "7d", now)).toBe(true);
    expect(passesEditedRange(Date.parse("2026-12-01T10:00:00Z"), "7d", now)).toBe(false);
    expect(passesEditedRange(now - 1000, "today", now)).toBe(true);
  });
});

describe("Survey's row menu on the phone", () => {
  const run = () => {};
  const labels = (list: ReturnType<typeof documentMenuItems>) => list.map((row) => ("separator" in row ? "—" : row.label));

  it("has Survey's rows in Survey's order, Walkthru's Send rows in Survey's place, Delete last behind a line", () => {
    const rows = documentMenuItems({ hasLabels: false, canPaste: false, isOwner: true, run });
    expect(labels(rows)).toEqual([
      "Details", "Rename", "Copy", "Paste", "Add label…", "Download", "Send to Survey", "Send to Plot", "Share", "—", "Delete",
    ]);
    const paste = rows.find((row) => !("separator" in row) && row.key === "paste");
    expect(paste && !("separator" in paste) && paste.disabled).toBe(true);
    const icons = rows.flatMap((row) => ("separator" in row ? [] : [row.icon]));
    expect(icons).toEqual([null, "edit", "copy", "paste", "tag", "download", "survey", "plot", "share", "trash"]);
  });

  it("says Edit labels… once a document has one, and explains Delete to someone who isn't its owner", () => {
    const rows = documentMenuItems({ hasLabels: true, canPaste: true, isOwner: false, run });
    expect(labels(rows)).toContain("Edit labels…");
    const del = rows.find((row) => !("separator" in row) && row.key === "delete");
    expect(del && !("separator" in del) && del.reason).toBe(NOT_OWNER_DELETE);
  });

  it("keeps Select mode's More to Download, Add labels… and the list export, each waiting for a pick", () => {
    const rows = selectionMoreItems({ count: 0, run });
    expect(labels(rows)).toEqual(["Download", "Add labels…", "Export list (CSV)"]);
    expect(rows.every((row) => "separator" in row || row.reason === "Select documents first.")).toBe(true);
    expect(selectionMoreItems({ count: 2, run }).every((row) => "separator" in row || !row.reason)).toBe(true);
  });
});
