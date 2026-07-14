// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import {
  storageKeyForWalkthrough,
  type RailBookmark,
  type SheetEntry,
} from "./floor-rail-model";

const WALKTHROUGH_ID = "walkthrough-1";

const entries: SheetEntry[] = [
  {
    key: "floor-1:0",
    floorId: "floor-1",
    pageIndex: 0,
    sheetNumber: 1,
    title: "Sheet 1",
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: null,
  },
  {
    key: "floor-1:1",
    floorId: "floor-1",
    pageIndex: 1,
    sheetNumber: 2,
    title: "Sheet 2",
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: null,
  },
  {
    key: "floor-2:0",
    floorId: "floor-2",
    pageIndex: 0,
    sheetNumber: 3,
    title: "Sheet 3",
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: null,
  },
];

function bookmark(
  overrides: Partial<RailBookmark> & Pick<RailBookmark, "id">,
): RailBookmark {
  return {
    name: overrides.id,
    type: "bookmark",
    parentId: null,
    order: 0,
    ...overrides,
  };
}

function seedBookmarks(bookmarks: RailBookmark[]) {
  window.localStorage.setItem(
    storageKeyForWalkthrough(WALKTHROUGH_ID),
    JSON.stringify(bookmarks),
  );
}

function storedBookmarks() {
  return JSON.parse(
    window.localStorage.getItem(storageKeyForWalkthrough(WALKTHROUGH_ID)) ?? "[]",
  ) as RailBookmark[];
}

function renderPanel(onJump = vi.fn()) {
  render(
    <BookmarksPanel
      walkthroughId={WALKTHROUGH_ID}
      entries={entries}
      activePageKey="floor-1:1"
      onJump={onJump}
    />,
  );
  return onJump;
}

describe("BookmarksPanel", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("creates a group from existing and new bookmarks without losing records", () => {
    seedBookmarks([
      bookmark({
        id: "loose",
        name: "Loose bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
      }),
      bookmark({ id: "untouched", name: "Untouched", order: 1 }),
    ]);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Add Bookmark" }));
    fireEvent.click(screen.getByRole("button", { name: "New Bookmark Group" }));
    const dialog = screen.getByRole("dialog", { name: "Create Bookmark Group" });
    fireEvent.change(within(dialog).getByLabelText("Group name"), {
      target: { value: "Mechanical" },
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add Loose bookmark to group" }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "New Bookmark" }));
    fireEvent.change(within(dialog).getByLabelText("Bookmark 2 name"), {
      target: { value: "AHU-1" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create Group" }));

    const stored = storedBookmarks();
    const folder = stored.find((item) => item.type === "folder");
    expect(stored).toHaveLength(4);
    expect(folder).toMatchObject({ name: "Mechanical", parentId: null });
    expect(stored.find((item) => item.id === "loose")?.parentId).toBe(folder?.id);
    expect(stored).toContainEqual(
      expect.objectContaining({
        name: "AHU-1",
        parentId: folder?.id,
        sheetNumber: 2,
      }),
    );
    expect(stored.find((item) => item.id === "untouched")).toBeTruthy();
  });

  it("shows group name and sheet validation errors in the dialog", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add Bookmark" }));
    fireEvent.click(screen.getByRole("button", { name: "New Bookmark Group" }));
    const dialog = screen.getByRole("dialog", { name: "Create Bookmark Group" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Create Group" }));
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "Enter a group name",
    );

    fireEvent.change(within(dialog).getByLabelText("Group name"), {
      target: { value: "Mechanical" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "New Bookmark" }));
    fireEvent.change(within(dialog).getByLabelText("Bookmark 1 name"), {
      target: { value: "AHU-1" },
    });
    fireEvent.change(within(dialog).getByLabelText("Bookmark 1 sheet"), {
      target: { value: "" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create Group" }));
    expect(within(dialog).getByRole("alert").textContent).toContain(
      "valid sheet number",
    );
    expect(storedBookmarks()).toEqual([]);
  });

  it("adds existing and new bookmarks to an existing group", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
      bookmark({
        id: "loose",
        name: "Loose bookmark",
        order: 1,
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
      }),
    ]);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Add bookmarks to Group A" }));
    const dialog = screen.getByRole("dialog", { name: "Add Bookmarks to Group A" });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Add Loose bookmark to group" }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "New Bookmark" }));
    fireEvent.change(within(dialog).getByLabelText("Bookmark 2 name"), {
      target: { value: "Fresh child" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Bookmarks" }));

    expect(storedBookmarks().find((item) => item.id === "loose")).toMatchObject({
      parentId: "folder",
      order: 0,
    });
    expect(storedBookmarks()).toContainEqual(
      expect.objectContaining({
        name: "Fresh child",
        parentId: "folder",
        order: 1,
        sheetNumber: 2,
      }),
    );
  });

  it("moves a bookmark from another group into the selected group", () => {
    seedBookmarks([
      bookmark({ id: "folder-a", name: "Group A", type: "folder", order: 0 }),
      bookmark({
        id: "nested",
        name: "Nested bookmark",
        parentId: "folder-a",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
      }),
      bookmark({ id: "folder-b", name: "Group B", type: "folder", order: 1 }),
    ]);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Add bookmarks to Group B" }));
    const dialog = screen.getByRole("dialog", { name: "Add Bookmarks to Group B" });
    fireEvent.click(
      within(dialog).getByRole("button", {
        name: "Add Nested bookmark to group",
      }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Bookmarks" }));

    expect(storedBookmarks().find((item) => item.id === "nested")).toMatchObject({
      parentId: "folder-b",
      order: 0,
    });
  });

  it("contains modal focus and restores it to the logical trigger", () => {
    renderPanel();
    const addBookmark = screen.getByRole("button", { name: "Add Bookmark" });
    addBookmark.focus();
    fireEvent.click(addBookmark);
    const newGroup = screen.getByRole("button", { name: "New Bookmark Group" });
    newGroup.focus();
    fireEvent.click(newGroup);

    const dialog = screen.getByRole("dialog", { name: "Create Bookmark Group" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    const close = within(dialog).getByRole("button", { name: "Close dialog" });
    const create = within(dialog).getByRole("button", { name: "Create Group" });
    create.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(create);

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(addBookmark);
  });

  it("focuses and restores the add-to-group dialog", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const trigger = screen.getByRole("button", {
      name: "Add bookmarks to Group A",
    });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Add Bookmarks to Group A" });
    expect(document.activeElement).toBe(
      within(dialog).getByRole("button", { name: "New Bookmark" }),
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(trigger);
  });

  it("validates inline group names and persists accepted edits", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const nameInput = screen.getByLabelText("Name for Group A") as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: "   " } });
    fireEvent.blur(nameInput);
    expect(storedBookmarks()[0].name).toBe("Group A");

    fireEvent.change(nameInput, { target: { value: "Mechanical" } });
    fireEvent.keyDown(nameInput, { key: "Enter" });
    expect(storedBookmarks()[0].name).toBe("Mechanical");
  });

  it("supports keyboard sibling, indent, and outdent moves from the reorder handle", () => {
    seedBookmarks([
      bookmark({ id: "first", name: "First", order: 0 }),
      bookmark({ id: "folder", name: "Group A", type: "folder", order: 1 }),
      bookmark({ id: "last", name: "Last", order: 2 }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Last" }), {
      key: "ArrowRight",
    });
    expect(storedBookmarks().find((item) => item.id === "last")?.parentId).toBe(
      "folder",
    );

    fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Last" }), {
      key: "ArrowLeft",
    });
    expect(storedBookmarks().find((item) => item.id === "last")).toMatchObject({
      parentId: null,
      order: 2,
    });

    fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Last" }), {
      key: "ArrowUp",
    });
    expect(
      storedBookmarks()
        .filter((item) => item.parentId === null)
        .sort((a, b) => a.order - b.order)
        .map((item) => item.id),
    ).toEqual(["first", "last", "folder"]);
  });

  it("does not announce rejected keyboard moves", () => {
    seedBookmarks([
      bookmark({ id: "first", name: "First", order: 0 }),
      bookmark({ id: "folder", name: "Group A", type: "folder", order: 1 }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const handle = screen.getByRole("button", { name: "Reorder First" });

    fireEvent.keyDown(handle, { key: "ArrowUp" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "ArrowRight" });

    expect(storedBookmarks().find((item) => item.id === "first")).toMatchObject({
      parentId: null,
      order: 0,
    });
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("supports pointer nesting and announces the result", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder", order: 0 }),
      bookmark({ id: "loose", name: "Loose", order: 1 }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    const folderRow = document.querySelector<HTMLElement>(
      '[data-bookmark-row-id="folder"]',
    )!;
    vi.spyOn(folderRow, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 140,
      left: 0,
      right: 200,
      width: 200,
      height: 40,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn().mockReturnValue(folderRow),
    });

    fireEvent.pointerDown(screen.getByRole("button", { name: "Reorder Loose" }), {
      button: 0,
      pointerId: 7,
      clientX: 50,
      clientY: 120,
    });
    fireEvent.pointerMove(window, { pointerId: 7, clientX: 50, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 7, clientX: 50, clientY: 120 });

    expect(storedBookmarks().find((item) => item.id === "loose")?.parentId).toBe(
      "folder",
    );
    expect(screen.getByRole("status").textContent).toContain(
      "Loose moved inside Group A",
    );
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("does not announce a pointer drop that would create a cycle", () => {
    seedBookmarks([
      bookmark({ id: "parent", name: "Parent", type: "folder", order: 0 }),
      bookmark({
        id: "child",
        name: "Child",
        type: "folder",
        parentId: "parent",
      }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Expand Parent" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));

    const childRow = document.querySelector<HTMLElement>(
      '[data-bookmark-row-id="child"]',
    )!;
    vi.spyOn(childRow, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 140,
      left: 0,
      right: 200,
      width: 200,
      height: 40,
      x: 0,
      y: 100,
      toJSON: () => ({}),
    });
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: vi.fn().mockReturnValue(childRow),
    });

    fireEvent.pointerDown(screen.getByRole("button", { name: "Reorder Parent" }), {
      button: 0,
      pointerId: 8,
      clientX: 50,
      clientY: 120,
    });
    fireEvent.pointerMove(window, { pointerId: 8, clientX: 50, clientY: 120 });
    fireEvent.pointerUp(window, { pointerId: 8, clientX: 50, clientY: 120 });

    expect(storedBookmarks().find((item) => item.id === "parent")?.parentId).toBeNull();
    expect(storedBookmarks().find((item) => item.id === "child")?.parentId).toBe(
      "parent",
    );
    expect(screen.getByRole("status").textContent).toBe("");
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("keeps per-walkthrough persistence and bookmark navigation", () => {
    seedBookmarks([
      bookmark({
        id: "sheet-3",
        name: "Roof",
        sheetNumber: 3,
        sheetKey: "floor-2:0",
        floorId: "floor-2",
        pageIndex: 0,
      }),
    ]);
    const onJump = renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Open Roof" }));
    expect(onJump).toHaveBeenCalledWith("floor-2", 0);
    expect(window.localStorage.getItem(storageKeyForWalkthrough("other"))).toBeNull();
  });
});
