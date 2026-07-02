// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { storageKeyForWalkthrough, type RailBookmark, type SheetEntry } from "./floor-rail-model";

const WALKTHROUGH_ID = "walkthrough-1";

function sheet(
  overrides: Partial<SheetEntry> & Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
): SheetEntry {
  return {
    pageIndex: 0,
    title: `Sheet ${overrides.sheetNumber}`,
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: null,
    ...overrides,
  };
}

const entries: SheetEntry[] = [
  sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1, pageIndex: 0 }),
  sheet({ key: "floor-1:1", floorId: "floor-1", sheetNumber: 2, pageIndex: 1 }),
  sheet({ key: "floor-2:0", floorId: "floor-2", sheetNumber: 3, pageIndex: 0 }),
];

function seedBookmarks(bookmarks: RailBookmark[]) {
  window.localStorage.setItem(
    storageKeyForWalkthrough(WALKTHROUGH_ID),
    JSON.stringify(bookmarks),
  );
}

function storedBookmarks(): RailBookmark[] {
  return JSON.parse(
    window.localStorage.getItem(storageKeyForWalkthrough(WALKTHROUGH_ID)) ?? "[]",
  );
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

  it("shows the empty state when no bookmarks are stored", () => {
    renderPanel();
    expect(
      screen.getByText("No bookmarks yet. Create one to get started."),
    ).toBeTruthy();
  });

  it("renders stored bookmarks and hides children of collapsed folders", () => {
    seedBookmarks([
      {
        id: "folder",
        name: "Group A",
        type: "folder",
        parentId: null,
        order: 0,
      },
      {
        id: "child",
        name: "Inside child",
        type: "bookmark",
        sheetNumber: 2,
        sheetKey: "floor-1:1",
        floorId: "floor-1",
        pageIndex: 1,
        parentId: "folder",
        order: 0,
      },
      {
        id: "root-bookmark",
        name: "Root bookmark",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: null,
        order: 1,
      },
    ]);
    renderPanel();

    expect(screen.getByText("Group A")).toBeTruthy();
    expect(screen.getByText("Root bookmark")).toBeTruthy();
    // Folders start collapsed, so nested rows are not rendered.
    expect(screen.queryByText("Inside child")).toBeNull();

    fireEvent.click(screen.getByTitle("Expand group"));
    expect(screen.getByText("Inside child")).toBeTruthy();
  });

  it("navigates to the bookmark sheet on click", () => {
    seedBookmarks([
      {
        id: "b",
        name: "Panel room",
        type: "bookmark",
        sheetNumber: 3,
        sheetKey: "floor-2:0",
        floorId: "floor-2",
        pageIndex: 0,
        parentId: null,
        order: 0,
      },
    ]);
    const onJump = renderPanel();

    fireEvent.click(screen.getByText("Panel room"));
    expect(onJump).toHaveBeenCalledWith("floor-2", 0);
  });

  it("falls back to sheetNumber navigation when the sheetKey is stale", () => {
    seedBookmarks([
      {
        id: "b",
        name: "Stale key",
        type: "bookmark",
        sheetNumber: 3,
        sheetKey: "deleted-floor:9",
        floorId: "deleted-floor",
        pageIndex: 9,
        parentId: null,
        order: 0,
      },
    ]);
    const onJump = renderPanel();

    fireEvent.click(screen.getByText("Stale key"));
    expect(onJump).toHaveBeenCalledWith("floor-2", 0);
  });

  it("creates a bookmark for the active sheet through the create popover", () => {
    renderPanel();

    fireEvent.click(screen.getByText("Add Bookmark"));
    fireEvent.change(screen.getByPlaceholderText("Bookmark name"), {
      target: { value: "Electrical room" },
    });
    // Sheet input is prefilled with the active sheet (2) when the menu opens.
    expect(
      (screen.getByPlaceholderText("Page number") as HTMLInputElement).value,
    ).toBe("2");
    fireEvent.click(screen.getByText("Create Bookmark"));

    expect(screen.getByText("Electrical room")).toBeTruthy();
    expect(storedBookmarks()).toEqual([
      expect.objectContaining({
        name: "Electrical room",
        sheetNumber: 2,
        sheetKey: "floor-1:1",
        floorId: "floor-1",
        pageIndex: 1,
        parentId: null,
        order: 0,
      }),
    ]);
  });

  it("renames a bookmark from the edit-mode inline input", () => {
    seedBookmarks([
      {
        id: "b",
        name: "Old name",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: null,
        order: 0,
      },
    ]);
    renderPanel();

    fireEvent.click(screen.getByText("Edit"));
    const nameInput = screen.getByLabelText("Bookmark name") as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "New name" } });
    fireEvent.blur(nameInput);

    expect(storedBookmarks()[0]).toEqual(expect.objectContaining({ name: "New name" }));
  });

  it("retargets a bookmark sheet from the edit-mode page input", () => {
    seedBookmarks([
      {
        id: "b",
        name: "Move me",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: null,
        order: 0,
      },
    ]);
    renderPanel();

    fireEvent.click(screen.getByText("Edit"));
    const pageInput = screen.getByLabelText("Bookmark page") as HTMLInputElement;
    fireEvent.change(pageInput, { target: { value: "3" } });
    fireEvent.blur(pageInput);

    expect(storedBookmarks()[0]).toEqual(
      expect.objectContaining({
        sheetNumber: 3,
        sheetKey: "floor-2:0",
        floorId: "floor-2",
        pageIndex: 0,
      }),
    );
  });

  it("clamps the edit-mode page input to the sheet count", () => {
    seedBookmarks([
      {
        id: "b",
        name: "Clamped",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: null,
        order: 0,
      },
    ]);
    renderPanel();

    fireEvent.click(screen.getByText("Edit"));
    const pageInput = screen.getByLabelText("Bookmark page") as HTMLInputElement;
    fireEvent.change(pageInput, { target: { value: "99" } });
    expect(pageInput.value).toBe("3");
  });

  it("adds a child bookmark at the active sheet from the folder plus button", () => {
    seedBookmarks([
      { id: "folder", name: "Group A", type: "folder", parentId: null, order: 0 },
    ]);
    renderPanel();

    fireEvent.click(screen.getByTitle("Add bookmark to group"));

    expect(screen.getByText("New Bookmark")).toBeTruthy();
    expect(storedBookmarks()).toEqual([
      expect.objectContaining({ id: "folder" }),
      expect.objectContaining({
        name: "New Bookmark",
        parentId: "folder",
        sheetNumber: 2,
        order: 0,
      }),
    ]);
  });

  it("deletes a folder branch after confirmation in edit mode", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    seedBookmarks([
      { id: "folder", name: "Group A", type: "folder", parentId: null, order: 0 },
      {
        id: "child",
        name: "Inside child",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: "folder",
        order: 0,
      },
    ]);
    renderPanel();

    fireEvent.click(screen.getByText("Edit"));
    fireEvent.click(screen.getByTitle("Delete"));

    expect(storedBookmarks()).toEqual([]);
  });

  it("creates a group with a new draft bookmark through the modal", () => {
    renderPanel();

    fireEvent.click(screen.getByText("Add Bookmark"));
    fireEvent.click(screen.getByText("New Bookmark Group"));
    fireEvent.change(screen.getByPlaceholderText("Enter bookmark group name"), {
      target: { value: "Mechanical" },
    });
    fireEvent.click(screen.getByText("New Bookmark"));
    fireEvent.change(screen.getByPlaceholderText("Bookmark name"), {
      target: { value: "AHU-1" },
    });
    fireEvent.click(screen.getByText("Create Group"));

    expect(screen.getByText("Mechanical")).toBeTruthy();
    const stored = storedBookmarks();
    const folder = stored.find((bookmark) => bookmark.type === "folder");
    expect(folder).toEqual(expect.objectContaining({ name: "Mechanical" }));
    expect(stored).toContainEqual(
      expect.objectContaining({
        name: "AHU-1",
        parentId: folder?.id,
        sheetNumber: 2,
      }),
    );
  });

  it("blocks group creation without a name and shows an inline error", () => {
    renderPanel();

    fireEvent.click(screen.getByText("Add Bookmark"));
    fireEvent.click(screen.getByText("New Bookmark Group"));
    fireEvent.click(screen.getByText("Create Group"));

    expect(screen.getByText("Please enter a name for the bookmark group.")).toBeTruthy();
    expect(storedBookmarks()).toEqual([]);
  });

  it("adds an existing root bookmark to a group via the edit-mode modal", () => {
    seedBookmarks([
      { id: "folder", name: "Group A", type: "folder", parentId: null, order: 0 },
      {
        id: "loose",
        name: "Loose bookmark",
        type: "bookmark",
        sheetNumber: 1,
        sheetKey: "floor-1:0",
        floorId: "floor-1",
        pageIndex: 0,
        parentId: null,
        order: 1,
      },
    ]);
    renderPanel();

    fireEvent.click(screen.getByText("Edit"));
    fireEvent.click(screen.getByTitle("Add bookmark to group"));
    expect(screen.getByText("Add Bookmarks to Group")).toBeTruthy();
    // Pick the existing bookmark from the candidates list.
    fireEvent.click(screen.getByText("Loose bookmark"));
    fireEvent.click(screen.getByText("Add Bookmarks"));

    expect(storedBookmarks()).toContainEqual(
      expect.objectContaining({ id: "loose", parentId: "folder" }),
    );
  });
});
