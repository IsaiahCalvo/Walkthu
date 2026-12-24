// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tidyCanvasMenu, type CanvasMenuItem } from "../canvas-context-menu";
import type { SheetPageActions } from "../floor-rail-sheets-panel";
import { pageMenuRows, selectPageText } from "./page-menu-rows";

const noop = () => {};
const base = {
  pageKey: "f:1",
  pageNumber: 2,
  paste: null,
  canPasteInPlace: false,
  hasMarks: true,
  hasLocked: false,
  onPasteInPlace: noop,
  onSelectMarks: noop,
  onSelectText: noop,
  onUnlockAll: noop,
  onSetScale: noop,
  onPickBlankSize: noop,
};
const actions = (over: Partial<SheetPageActions> = {}): SheetPageActions => ({
  onMovePage: noop,
  onDeletePages: noop,
  onInsertBlankPage: noop,
  onRotatePage: noop,
  onCopyPage: noop,
  onStepPage: noop,
  clipboard: { canPaste: () => true, onCut: noop, onCopy: noop, onPaste: noop },
  visibleCount: 3,
  ...over,
});
const words = (rows: readonly CanvasMenuItem[]): unknown[] =>
  rows.map((row) =>
    row === "separator" ? "-" : "submenu" in row ? { [row.label]: words(row.submenu) } : row.disabled ? `(${row.label})` : row.label,
  );
const find = (rows: readonly CanvasMenuItem[], label: string): CanvasMenuItem | undefined => {
  for (const row of rows) {
    if (row === "separator") continue;
    if (row.label === label) return row;
    const inner = "submenu" in row ? find(row.submenu, label) : undefined;
    if (inner) return inner;
  }
  return undefined;
};
const press = (rows: readonly CanvasMenuItem[], label: string) => {
  const row = find(rows, label);
  if (!row || row === "separator" || "submenu" in row) throw new Error(`No row ${label}`);
  row.onSelect();
};

describe("the page's right-click menu", () => {
  it("lists Survey's rows in Survey's order", () => {
    expect(words(tidyCanvasMenu(pageMenuRows({ ...base, pageActions: actions() })))).toEqual([
      "(Paste in place)",
      { "Select all": ["Marks on this page", "Text on this page"] },
      "(Unlock all)",
      "Set page scale",
      "-",
      { "Insert page": ["Blank page above", "Blank page below", "Blank page, pick size…"] },
      { "Copy or move page": ["Cut", "Copy", "Paste above", "Paste below", "Duplicate", "Move up", "Move down"] },
      { "Rotate page": ["Rotate left", "Rotate right"] },
      "-",
      "Delete page",
    ]);
  });

  it("shows Paste only when something is copied", () => {
    const run = vi.fn();
    const rows = pageMenuRows({ ...base, paste: { disabled: false, run }, canPasteInPlace: true, hasLocked: true });
    expect(words(rows).slice(0, 2)).toEqual(["Paste", "Paste in place"]);
    expect(words(rows)).toContain("Unlock all");
    press(rows, "Paste");
    expect(run).toHaveBeenCalledOnce();
  });

  it("moves the page one place, and greys the way that has no room", () => {
    const onStepPage = vi.fn();
    const rows = (pageNumber: number) => pageMenuRows({ ...base, pageNumber, pageActions: actions({ onStepPage }) });
    press(rows(2), "Move up");
    press(rows(2), "Move down");
    expect(onStepPage.mock.calls).toEqual([["f:1", -1], ["f:1", 1]]);
    expect(find(rows(1), "Move up")).toMatchObject({ disabled: true });
    expect(find(rows(3), "Move down")).toMatchObject({ disabled: true });
  });

  it("pastes a page above or below, and greys Paste with nothing to paste", () => {
    const onPaste = vi.fn();
    const clipboard = { canPaste: () => true, onCut: noop, onCopy: noop, onPaste };
    const rows = pageMenuRows({ ...base, pageActions: actions({ clipboard }) });
    press(rows, "Paste above");
    press(rows, "Paste below");
    expect(onPaste.mock.calls).toEqual([["f:1", "before"], ["f:1", "after"]]);
    const empty = pageMenuRows({ ...base, pageActions: actions({ clipboard: { ...clipboard, canPaste: () => false } }) });
    expect(find(empty, "Paste above")).toMatchObject({ disabled: true });
  });

  it("keeps the last page", () => {
    expect(find(pageMenuRows({ ...base, pageActions: actions({ visibleCount: 1 }) }), "Delete page")).toMatchObject({
      disabled: true,
    });
  });
});

describe("Text on this page", () => {
  // jsdom has no CSS.escape.
  beforeEach(() => vi.stubGlobal("CSS", { escape: (value: string) => value }));
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("picks every word on that page only", async () => {
    document.body.innerHTML = `
      <div class="survey-pdfjs-page-div"><div class="pdfjsTextLayer">First</div><div data-page-key="f:0"></div></div>
      <div class="survey-pdfjs-page-div"><div class="pdfjsTextLayer"><span>Fire</span> <span>door</span></div><div data-page-key="f:1"></div></div>`;
    expect(await selectPageText("f:1")).toBe(true);
    expect(window.getSelection()?.toString()).toBe("Fire door");
  });

  it("says no when the page has no words", async () => {
    document.body.innerHTML = `<div class="survey-pdfjs-page-div"><div class="pdfjsTextLayer"></div><div data-page-key="f:1"></div></div>`;
    expect(await selectPageText("f:1")).toBe(false);
  });
});
