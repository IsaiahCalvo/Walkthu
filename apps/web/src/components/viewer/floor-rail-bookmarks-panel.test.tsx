// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookmarksPanel } from "./floor-rail-bookmarks-panel";
import { SurveyToasts } from "./survey-toasts";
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

function renderPanel(onJump = vi.fn(), pages = entries, pdfCache = new Map()) {
  render(
    <BookmarksPanel
      walkthroughId={WALKTHROUGH_ID}
      entries={pages}
      activePageKey="floor-1:1"
      isActive
      pdfCache={pdfCache}
      onJump={onJump}
    />,
  );
  return onJump;
}

// The header's +. An empty panel shows a second "Add bookmark" under its words.
const openCreate = () => fireEvent.click(screen.getAllByRole("button", { name: "Add bookmark" })[0]);
const openNewFolder = () => {
  openCreate();
  fireEvent.click(screen.getByText("New folder"));
  return screen.getByRole("dialog", { name: "New folder" });
};
const lastToast = (spy: ReturnType<typeof vi.fn>) => (spy.mock.lastCall?.[0] as CustomEvent | undefined)?.detail?.message;

describe("BookmarksPanel", () => {
  const onToast = vi.fn();
  beforeEach(() => {
    window.localStorage.clear();
    window.addEventListener("app-toast", onToast);
  });

  afterEach(() => {
    window.removeEventListener("app-toast", onToast);
    onToast.mockClear();
    cleanup();
    vi.restoreAllMocks();
  });

  it("makes a bookmark on the open page", () => {
    renderPanel();
    openCreate();
    fireEvent.change(screen.getByLabelText("Bookmark name"), { target: { value: "Lobby" } });
    fireEvent.click(screen.getByRole("button", { name: "Current page" }));
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(storedBookmarks()).toEqual([
      expect.objectContaining({
        name: "Lobby", type: "bookmark", sheetNumber: 2, sheetKey: "floor-1:1", floorId: "floor-1", pageIndex: 1,
      }),
    ]);
  });

  it("makes a folder from bookmarks it has and new ones, and loses none", () => {
    seedBookmarks([
      bookmark({ id: "loose", name: "Loose bookmark", sheetNumber: 1, sheetKey: "floor-1:0", floorId: "floor-1", pageIndex: 0 }),
      bookmark({ id: "untouched", name: "Untouched", order: 1 }),
    ]);
    renderPanel();
    const dialog = openNewFolder();
    fireEvent.change(within(dialog).getByLabelText("Folder name"), { target: { value: "Mechanical" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /^Loose bookmark/ }));
    fireEvent.click(within(dialog).getByRole("button", { name: "New bookmark" }));
    fireEvent.change(within(dialog).getByLabelText("Bookmark name"), { target: { value: "AHU-1" } });
    fireEvent.change(within(dialog).getByLabelText("Page number"), { target: { value: "2" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    const stored = storedBookmarks();
    const folder = stored.find((item) => item.type === "folder");
    expect(stored).toHaveLength(4);
    expect(folder).toMatchObject({ name: "Mechanical", parentId: null });
    expect(stored.find((item) => item.id === "loose")?.parentId).toBe(folder?.id);
    expect(stored).toContainEqual(expect.objectContaining({ name: "AHU-1", parentId: folder?.id, sheetNumber: 2 }));
    expect(stored.find((item) => item.id === "untouched")?.parentId).toBeNull();
  });

  it("keeps Create off with no name and refuses a page the walk doesn't have", () => {
    renderPanel();
    const dialog = openNewFolder();
    expect((within(dialog).getByRole("button", { name: "Create" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Folder name"), { target: { value: "Mechanical" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "New bookmark" }));
    fireEvent.change(within(dialog).getByLabelText("Bookmark name"), { target: { value: "AHU-1" } });
    fireEvent.change(within(dialog).getByLabelText("Page number"), { target: { value: "99" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));
    expect(lastToast(onToast)).toContain("valid page number");
    expect(storedBookmarks()).toEqual([]);
  });

  it("adds a bookmark for the open page to a folder with its plus", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
      bookmark({ id: "taken", name: "New bookmark", order: 1 }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Add bookmark to folder" }));
    expect(storedBookmarks()).toContainEqual(
      expect.objectContaining({ name: "New bookmark 2", parentId: "folder", order: 0, sheetNumber: 2 }),
    );
  });

  it("puts the cursor in the folder's name", async () => {
    renderPanel();
    const dialog = openNewFolder();
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByLabelText("Folder name")));
  });

  it("renames in place and refuses an empty name or one already used", () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
      bookmark({ id: "other", name: "Group B", type: "folder", order: 1 }),
    ]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit bookmarks" }));
    const name = () => screen.getAllByLabelText("Folder name")[0] as HTMLInputElement;
    const rename = (value: string) => {
      fireEvent.focus(name());
      fireEvent.change(name(), { target: { value } });
      fireEvent.blur(name());
    };
    rename("   ");
    expect(storedBookmarks()[0].name).toBe("Group A");
    rename("Group B");
    expect(storedBookmarks()[0].name).toBe("Group A");
    expect(lastToast(onToast)).toContain("already exists");
    rename("Mechanical");
    expect(storedBookmarks()[0].name).toBe("Mechanical");
  });

  it("deletes a folder with what is in it, and Undo brings both back", async () => {
    seedBookmarks([
      bookmark({ id: "folder", name: "Group A", type: "folder" }),
      bookmark({ id: "nested", name: "Nested", parentId: "folder" }),
      bookmark({ id: "last", name: "Last", order: 1 }),
    ]);
    render(<SurveyToasts />);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit bookmarks" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]);
    expect(storedBookmarks().map((item) => item.id)).toEqual(["last"]);
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(storedBookmarks().map((item) => item.id).sort()).toEqual(["folder", "last", "nested"]);
    expect(storedBookmarks().find((item) => item.id === "nested")?.parentId).toBe("folder");
  });

  it("opens a row's menu on a right press on its name, but not while the name is being typed in", () => {
    seedBookmarks([bookmark({ id: "folder", name: "Group A", type: "folder" })]);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit bookmarks" }));
    const name = screen.getByLabelText("Folder name");
    const rightPress = () => {
      fireEvent.mouseDown(name, { button: 2 });
      name.focus();
      fireEvent.contextMenu(name);
    };
    rightPress();
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    cleanup();

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Edit bookmarks" }));
    const typing = screen.getByLabelText("Folder name");
    typing.focus();
    fireEvent.mouseDown(typing, { button: 2 });
    fireEvent.contextMenu(typing);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("keeps each walk's own bookmarks and goes to a bookmark's page", () => {
    seedBookmarks([
      bookmark({ id: "sheet-3", name: "Roof", sheetNumber: 3, sheetKey: "floor-2:0", floorId: "floor-2", pageIndex: 0 }),
    ]);
    const onJump = renderPanel();
    fireEvent.click(document.querySelector('[data-bookmark-drag-row="sheet-3"]')!);
    expect(onJump).toHaveBeenCalledWith("floor-2", 0);
    expect(window.localStorage.getItem(storageKeyForWalkthrough("other"))).toBeNull();
  });

  it("shows the PDF's own bookmarks in their folders, and does not bring back one that was deleted", async () => {
    const pdf = {
      numPages: 2,
      getOutline: async () => [
        { title: "Security", dest: null, items: [{ title: "Lobby cameras", dest: [1], items: [] }] },
        { title: "Cover", dest: [0], items: [] },
        { title: "Maker's site", dest: null, url: "https://example.com", items: [] },
      ],
    };
    const pages = entries.map((entry) => (entry.floorId === "floor-1" ? { ...entry, assetId: "file-1", signedUrl: "blob:one" } : entry));
    const open = () => renderPanel(vi.fn(), pages, new Map([["blob:one", Promise.resolve(pdf)]]) as never);
    seedBookmarks([bookmark({ id: "mine", name: "Mine" })]);
    const onJump = open();
    await waitFor(() => expect(storedBookmarks().map((row) => row.name)).toEqual(["Mine", "Security", "Lobby cameras", "Cover"]));
    const [, folder, inside] = storedBookmarks();
    expect(folder).toMatchObject({ type: "folder", parentId: null });
    expect(inside).toMatchObject({ type: "bookmark", parentId: folder!.id, sheetKey: "floor-1:1" });
    fireEvent.click(document.querySelector(`[data-bookmark-drag-row="${storedBookmarks()[3]!.id}"]`)!);
    expect(onJump).toHaveBeenCalledWith("floor-1", 0);

    cleanup();
    seedBookmarks(storedBookmarks().slice(0, 1));
    open();
    await Promise.resolve();
    expect(storedBookmarks().map((row) => row.name)).toEqual(["Mine"]);
  });

  it("keeps the bookmarks another tab makes, and writes none of them over", () => {
    seedBookmarks([bookmark({ id: "first", sheetNumber: 1 })]);
    renderPanel();
    seedBookmarks([bookmark({ id: "first", sheetNumber: 1 }), bookmark({ id: "other tab", sheetNumber: 2, order: 1 })]);
    fireEvent(window, new StorageEvent("storage", { key: storageKeyForWalkthrough(WALKTHROUGH_ID), newValue: "[]" }));
    expect(screen.getByText("other tab")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit bookmarks" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[0]!);
    expect(storedBookmarks().map((row) => row.id)).toEqual(["other tab"]);
  });
});
