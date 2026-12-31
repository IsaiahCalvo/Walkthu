// @vitest-environment jsdom

import { backLayerCount } from "@/lib/back-layer";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SheetsPanel,
  dropOrder,
  dropTarget,
  type SheetPageActions,
} from "./floor-rail-sheets-panel";
import type { SheetEntry } from "./floor-rail-model";

const versionMocks = vi.hoisted(() => ({
  list: vi.fn(async () => ({
    ok: true as const,
    versions: [
      { assetId: "a2", version: 2, fileName: "Rev B.pdf", format: "pdf", uploadedAt: "2026-11-15T10:00:00Z", current: true },
      { assetId: "a1", version: 1, fileName: "Set.pdf", format: "pdf", uploadedAt: "2026-11-01T10:00:00Z", current: false },
    ],
  })),
  upload: vi.fn(async () => ({ ok: true as const, version: 3 })),
}));
vi.mock("@/app/actions/drawing-revision-actions", () => ({
  listDrawingVersionsAction: versionMocks.list,
  openDrawingVersionAction: vi.fn(),
}));
vi.mock("@/lib/drawing-revision-upload", () => ({ uploadDrawingRevision: versionMocks.upload }));
const planMocks = vi.hoisted(() => ({
  upload: vi.fn(async () => ({ ok: true as const, walkthroughId: "w" })),
}));
vi.mock("@/lib/upload-flow", () => ({ uploadFloorPlanToWalkthrough: planMocks.upload }));

function sheet(
  overrides: Partial<SheetEntry> & Pick<SheetEntry, "key" | "floorId" | "sheetNumber">,
): SheetEntry {
  return {
    key: overrides.key,
    floorId: overrides.floorId,
    pageIndex: overrides.pageIndex ?? 0,
    sheetNumber: overrides.sheetNumber,
    title: overrides.title ?? `Sheet ${overrides.sheetNumber}`,
    nodeCount: overrides.nodeCount ?? 0,
    thumbnailHint: overrides.thumbnailHint ?? "PDF",
    assetFormat: overrides.assetFormat ?? "pdf",
    signedUrl: overrides.signedUrl ?? "https://example.com/sheet.pdf",
    ...(overrides.rotation ? { rotation: overrides.rotation } : {}),
    ...(overrides.blank ? { blank: true as const, sourcePageIndex: overrides.sourcePageIndex } : {}),
  };
}

describe("SheetsPanel", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("marks the active sheet and jumps to clicked sheets", () => {
    const onJump = vi.fn();
    const entries = [
      sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 }),
      sheet({ key: "floor-2:0", floorId: "floor-2", sheetNumber: 2 }),
    ];

    render(
      <SheetsPanel
        entries={entries}
        activePageKey="floor-2:0"
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={onJump}
      />,
    );

    const buttons = screen.getAllByRole("button");
    expect(buttons[0].getAttribute("aria-current")).toBeNull();
    expect(buttons[1].getAttribute("aria-current")).toBe("page");

    fireEvent.click(buttons[1]);
    expect(onJump).toHaveBeenCalledWith("floor-2", 0);
  });

  it("on a phone, keeps the page menu short: the less used rows sit under More, as Survey's", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    }));
    const onMovePage = vi.fn();
    render(
      <SheetsPanel
        entries={[
          sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 }),
          sheet({ key: "floor-1:1", floorId: "floor-1", pageIndex: 1, sheetNumber: 2 }),
        ]}
        activePageKey="floor-1:0"
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
        pageActions={{
          onMovePage, onDeletePages: vi.fn(), onInsertBlankPage: vi.fn(), onCopyPage: vi.fn(),
          onRotatePage: vi.fn(), onResetPage: vi.fn(), onSavePageLocation: vi.fn(),
        }}
      />,
    );
    const rows = () => screen.getAllByRole("menuitem").map((row) => row.textContent);
    fireEvent.click(screen.getByRole("button", { name: "Page 1 actions" }));
    const short = ["Select", "Duplicate", "Rotate left", "Rotate right", "More", "Delete"];
    expect(rows()).toEqual(short);
    fireEvent.click(screen.getByRole("menuitem", { name: "More" }));
    expect(rows()).toEqual([
      "Page 1", "Blank page above", "Blank page below", "Blank page, pick size…",
      "Reset", "Building, Wing, Floor…", "Move up", "Move down",
    ]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Page 1" }));
    expect(rows()).toEqual(short);
    fireEvent.click(screen.getByRole("menuitem", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
    expect(onMovePage).toHaveBeenCalledWith("floor-1:0", "floor-1:1", "after");
    expect(screen.queryByRole("menu")).toBeNull();
    // The next menu starts short again.
    fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
    expect(rows()).toEqual(short);
    // Select ticks that page and leaves the rest to be tapped.
    fireEvent.click(screen.getByRole("menuitem", { name: "Select" }));
    const ticks = ["Page 1", "Page 2"].map((name) => screen.getByRole("button", { name }).getAttribute("aria-pressed"));
    expect(ticks).toEqual(["false", "true"]);
  });

  it("on a phone, shows Survey's page count over a two-column grid, and Add puts a blank page after the open one", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
    }));
    const onInsertBlankPage = vi.fn();
    const entries = [
      sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 }),
      sheet({ key: "floor-1:1", floorId: "floor-1", pageIndex: 1, sheetNumber: 2 }),
      sheet({ key: "floor-2:0", floorId: "floor-2", sheetNumber: 3 }),
    ];
    render(
      <SheetsPanel
        entries={entries}
        activePageKey="floor-1:1"
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
        pageActions={{ onMovePage: vi.fn(), onDeletePages: vi.fn(), onInsertBlankPage }}
      />,
    );
    expect(screen.getByTestId("phone-pages-counter").textContent).toBe("2/ 3 pages");
    expect(screen.getByTestId("sheets-list").hasAttribute("data-phone-pages")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onInsertBlankPage).toHaveBeenCalledWith("floor-1:1", "after");
  });

  it("ticks several pages on a phone with Select, and acts on them all", () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const onJump = vi.fn();
    const onDeletePages = vi.fn();
    const page = (key: string, sheetNumber: number) => sheet({ key, floorId: key, sheetNumber });
    render(
      <SheetsPanel
        entries={[page("a:0", 1), page("b:0", 2), page("c:0", 3)]}
        activePageKey="b:0"
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={onJump}
        pageActions={{ onMovePage: vi.fn(), onDeletePages, onInsertBlankPage: vi.fn(), onCopyPages: vi.fn() }}
      />,
    );
    const ticked = () => screen.getAllByRole("button", { name: /^Page \d$/ }).map((card) => card.getAttribute("aria-pressed"));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(ticked()).toEqual(["false", "false", "false"]);
    // Every page keeps its "...", as Survey's; its menu leaves the ticks alone.
    expect(screen.getByRole("button", { name: "Page 1 actions" })).toBeTruthy();
    const bar = screen.getByRole("toolbar", { name: "Selected pages actions" });
    expect(within(bar).getByRole("button", { name: "Delete" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Page 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 3" }));
    expect(onJump).not.toHaveBeenCalled();
    expect(ticked()).toEqual(["true", "false", "true"]);
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(within(bar).getByRole("button", { name: "Delete" }));
    expect(onDeletePages).toHaveBeenCalledWith(["a:0", "c:0"]);
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(within(bar).getByRole("button", { name: "Delete" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(ticked()).toEqual([null, null, null]);
    fireEvent.click(screen.getByRole("button", { name: "Page 3" }));
    expect(onJump).toHaveBeenCalledWith("c:0", 0);
  });

  it("ends Select with Back before the sheet shuts, and only while Pages is showing", () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    const panel = (isActive: boolean) => (
      <SheetsPanel
        entries={[sheet({ key: "a:0", floorId: "a:0", sheetNumber: 1 })]}
        activePageKey="a:0"
        isActive={isActive}
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
        pageActions={{ onMovePage: vi.fn(), onDeletePages: vi.fn(), onInsertBlankPage: vi.fn() }}
      />
    );
    const { rerender } = render(panel(true));
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    expect(backLayerCount()).toBe(1);
    rerender(panel(false));
    expect(backLayerCount()).toBe(0);
    rerender(panel(true));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(backLayerCount()).toBe(0);
  });

  it("renders PDF thumbnails when available", () => {
    render(
      <SheetsPanel
        entries={[sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })]}
        activePageKey={null}
        thumbnails={{
          "floor-1:0": {
            src: "data:image/jpeg;base64,thumb",
            width: 180,
            height: 120,
          },
        }}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
      />,
    );

    expect(screen.getByAltText("Sheet 1").getAttribute("src")).toBe(
      "data:image/jpeg;base64,thumb",
    );
  });

  it("turns a turned page's thumbnail the same way", () => {
    render(
      <SheetsPanel
        entries={[sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1, rotation: 90 })]}
        activePageKey={null}
        thumbnails={{
          "floor-1:0": { src: "data:image/jpeg;base64,thumb", width: 180, height: 120 },
        }}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
      />,
    );
    const image = screen.getByAltText("Sheet 1");
    // The picture and the marks over it turn together, as one sheet.
    const turned = image.parentElement as HTMLElement;
    expect(turned.style.transform).toBe("translate(-50%, -50%) rotate(90deg)");
    expect(turned.dataset.thumbnailRotation).toBe("90");
    // A landscape page turned a quarter shows as a portrait box.
    expect((turned.parentElement as HTMLElement).style.paddingBottom).toBe("150%");
  });

  it("shows a blank page as an empty card shaped like its source page", () => {
    render(
      <SheetsPanel
        entries={[
          sheet({ key: "floor-1:1000001", floorId: "floor-1", pageIndex: 1000001, sheetNumber: 1, blank: true, sourcePageIndex: 0 }),
        ]}
        activePageKey={null}
        thumbnails={{
          "floor-1:0": { src: "data:image/jpeg;base64,thumb", width: 200, height: 100 },
        }}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
      />,
    );
    expect(screen.queryByAltText("Sheet 1")).toBeNull();
    const card = document.querySelector<HTMLElement>("[data-blank-thumbnail]")!;
    expect((card.parentElement!.parentElement as HTMLElement).style.paddingBottom).toBe("50%");
  });

  it("renders image sheets directly from their signed URL", () => {
    render(
      <SheetsPanel
        entries={[
          sheet({
            key: "floor-1:0",
            floorId: "floor-1",
            sheetNumber: 1,
            assetFormat: "png",
            signedUrl: "https://example.com/sheet.png",
          }),
        ]}
        activePageKey={null}
        thumbnails={{}}
        onThumbnailVisible={vi.fn()}
        onJump={vi.fn()}
      />,
    );

    expect(screen.getByAltText("Sheet 1").getAttribute("src")).toBe(
      "https://example.com/sheet.png",
    );
  });

  it("reports thumbnail visibility when IntersectionObserver is unavailable", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const onThumbnailVisible = vi.fn();
    const entry = sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 });

    render(
      <SheetsPanel
        entries={[entry]}
        activePageKey={null}
        thumbnails={{}}
        onThumbnailVisible={onThumbnailVisible}
        onJump={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(onThumbnailVisible).toHaveBeenCalledWith(entry);
    });
  });

  describe("page actions", () => {
    const entries = [
      sheet({ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1 }),
      sheet({ key: "f:1", floorId: "f", pageIndex: 1, sheetNumber: 2 }),
      sheet({ key: "g:0", floorId: "g", pageIndex: 0, sheetNumber: 3 }),
    ];
    function renderWithActions(overrides: Partial<SheetPageActions> = {}) {
      const actions: SheetPageActions = {
        onMovePage: vi.fn(),
        onDeletePages: vi.fn(),
        ...overrides,
      };
      render(
        <SheetsPanel
          entries={entries}
          activePageKey={null}
          thumbnails={{}}
          onThumbnailVisible={vi.fn()}
          onJump={vi.fn()}
          pageActions={actions}
        />,
      );
      return actions;
    }

    const card = (key: string) => document.querySelector<HTMLElement>(`[data-sheet-key="${key}"]`)!;
    const pickedKeys = () =>
      [...document.querySelectorAll<HTMLElement>("[data-selected]")].map((one) => one.dataset.sheetKey);
    const menuRows = () => screen.getAllByRole("menuitem").map((row) => row.textContent);

    it("shows Survey's rows in Survey's order, and deletes the page", () => {
      const actions = renderWithActions({
        onCopyPage: vi.fn(),
        onInsertBlankPage: vi.fn(),
        onRotatePage: vi.fn(),
        onResetPage: vi.fn(),
        onCutPages: vi.fn(),
        onCopyPages: vi.fn(),
        onPastePages: vi.fn(async () => []),
        pageClipboard: null,
      });
      // Survey's page button: 44px on a phone (#684).
      expect(screen.getByRole("button", { name: "Page 3 actions" }).className).toContain("phone:h-11");
      fireEvent.click(screen.getByRole("button", { name: "Page 3 actions" }));
      expect(menuRows()).toEqual([
        "Cut", "Copy", "Paste above", "Paste below", "Duplicate",
        "Blank page above", "Blank page below", "Blank page, pick size…",
        "Rotate left", "Rotate right", "Reset", "Delete",
      ]);
      expect(screen.getByRole("menuitem", { name: "Paste below" })).toHaveProperty("disabled", true);
      expect(screen.getByRole("menuitem", { name: "Reset" })).toHaveProperty("disabled", true);
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      expect(actions.onDeletePages).toHaveBeenCalledWith(["g:0"]);
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("names each page and picks several with Ctrl, Shift and Ctrl+A, for one menu", async () => {
      const onRotatePages = vi.fn();
      const actions = renderWithActions({
        onRotatePage: vi.fn(),
        onRotatePages,
        onCutPages: vi.fn(),
        onPastePages: vi.fn(async () => ["f:1"]),
        pageClipboard: { keys: ["f:0"], type: "copy" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Page 1" }));
      expect(pickedKeys()).toEqual(["f:0"]);
      fireEvent.click(card("g:0"), { ctrlKey: true });
      expect(pickedKeys()).toEqual(["f:0", "g:0"]);
      fireEvent.contextMenu(card("g:0"));
      expect(screen.getByRole("menu", { name: "2 pages" })).toBeTruthy();
      fireEvent.click(screen.getByRole("menuitem", { name: "Rotate right" }));
      expect(onRotatePages).toHaveBeenCalledWith(["f:0", "g:0"], 1);

      fireEvent.click(card("f:1"));
      fireEvent.click(card("g:0"), { shiftKey: true });
      expect(pickedKeys()).toEqual(["f:1", "g:0"]);
      // A page outside the pick is picked on its own.
      fireEvent.contextMenu(card("f:0"));
      expect(pickedKeys()).toEqual(["f:0"]);
      fireEvent.click(screen.getByRole("menuitem", { name: "Paste above" }));
      expect(actions.onPastePages).toHaveBeenCalledWith("f:0", "before");
      // What was pasted is picked.
      await waitFor(() => expect(pickedKeys()).toEqual(["f:1"]));

      const list = screen.getByTestId("sheets-list").parentElement!;
      list.getClientRects = () => [{}] as unknown as DOMRectList;
      card("f:1").focus();
      fireEvent.keyDown(card("f:1"), { key: "a", ctrlKey: true });
      expect(pickedKeys()).toEqual(["f:0", "f:1", "g:0"]);
      // A walkthrough keeps at least one page.
      fireEvent.contextMenu(card("f:0"));
      expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveProperty("disabled", true);
    });

    it("turns a PDF page from the page menu", () => {
      const onRotatePage = vi.fn();
      renderWithActions({ onRotatePage });
      fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Rotate right" }));
      expect(onRotatePage).toHaveBeenCalledWith("f:1", 1);
      fireEvent.click(screen.getByRole("button", { name: "Page 1 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Rotate left" }));
      expect(onRotatePage).toHaveBeenCalledWith("f:0", -1);
    });

    it("adds a blank page above or below from the page menu", () => {
      const onInsertBlankPage = vi.fn();
      renderWithActions({ onInsertBlankPage });
      fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Blank page above" }));
      expect(onInsertBlankPage).toHaveBeenCalledWith("f:1", "before");
      fireEvent.click(screen.getByRole("button", { name: "Page 3 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Blank page below" }));
      expect(onInsertBlankPage).toHaveBeenCalledWith("g:0", "after");
    });

    it("duplicates a PDF page from the page menu", () => {
      const onCopyPage = vi.fn();
      renderWithActions({ onCopyPage });
      fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
      expect(onCopyPage).toHaveBeenCalledWith("f:1");
      expect(screen.queryByRole("menu")).toBeNull();
    });

    it("shows a drawing's versions and uploads a new one from the page menu", async () => {
      const onRevised = vi.fn();
      renderWithActions({ drawingVersions: { walkthroughId: "w", onRevised } });
      fireEvent.click(screen.getByRole("button", { name: "Page 3 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Drawing versions…" }));
      expect(versionMocks.list).toHaveBeenCalledWith({ walkthroughId: "w", floorId: "g" });
      expect(await screen.findByText("Rev B.pdf")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: "Open" })).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
      const input = document.querySelector<HTMLInputElement>("[data-drawing-version-input]")!;
      const pick = vi.spyOn(input, "click");
      fireEvent.click(screen.getByRole("menuitem", { name: "Upload new version…" }));
      expect(pick).toHaveBeenCalled();
      const file = new File(["%PDF"], "Rev C.pdf", { type: "application/pdf" });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(onRevised).toHaveBeenCalledWith(3));
      expect(versionMocks.upload).toHaveBeenCalledWith(
        expect.objectContaining({ walkthroughId: "w", floorId: "f", file }),
      );
    });

    it("adds another plan file as new pages from the page menu (Walkthu #345)", async () => {
      const onRevised = vi.fn();
      renderWithActions({ drawingVersions: { walkthroughId: "w", onRevised } });
      fireEvent.click(screen.getByRole("button", { name: "Page 1 actions" }));
      const input = document.querySelector<HTMLInputElement>("[data-add-plan-file-input]")!;
      const pick = vi.spyOn(input, "click");
      fireEvent.click(screen.getByRole("menuitem", { name: "Add plan file…" }));
      expect(pick).toHaveBeenCalled();
      const file = new File(["%PDF"], "Second Floor.pdf", { type: "application/pdf" });
      const reloaded = vi.fn();
      const stop = addWalkthroughEventListener("walkthrough.content.reload", reloaded);
      fireEvent.change(input, { target: { files: [file] } });
      // The open walk takes the new pages in; nothing is loaded again (KAL-1054).
      await waitFor(() => expect(reloaded).toHaveBeenCalledOnce());
      stop();
      expect(reloaded.mock.calls[0]![0].detail).toEqual({ walkthroughId: "w" });
      expect(onRevised).not.toHaveBeenCalled();
      expect(planMocks.upload).toHaveBeenCalledWith(
        expect.objectContaining({ walkthroughId: "w", floorName: "Second Floor", levelIndex: 2, file }),
      );
    });

    it("leaves drawing versions out of the menu when they are off", () => {
      renderWithActions();
      fireEvent.click(screen.getByRole("button", { name: "Page 1 actions" }));
      expect(screen.queryByRole("menuitem", { name: "Upload new version…" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Drawing versions…" })).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Add plan file…" })).toBeNull();
    });

    it("carries a page under the pointer and drops it in its gap", async () => {
      // Three cards of 100px, one under the other.
      const boxes = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const at = ["f:0", "f:1", "g:0"].indexOf(this.dataset.sheetCard ?? "");
        // What is not a card is the strip, or the lifted page over card 3.
        const [top, height] = at >= 0 ? [at * 100, 100] : this.dataset.testid ? [0, 300] : [200, 100];
        return { top, height, bottom: top + height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON() {} } as DOMRect;
      });
      try {
        const actions = renderWithActions();
        const order = () =>
          [...document.querySelectorAll<HTMLElement>("[data-sheet-card]")].map((one) => one.dataset.sheetCard);
        fireEvent.mouseDown(card("g:0"), { button: 0, clientX: 50, clientY: 250 });
        fireEvent.mouseMove(document, { clientX: 50, clientY: 235 });
        await waitFor(() => expect(document.querySelector("[data-page-drag]")).toBeTruthy());
        // Its card is the empty gap; its picture is what you hold.
        expect(document.querySelector('[data-sheet-card="g:0"]')!.hasAttribute("data-drag-placeholder")).toBe(true);
        await act(async () => {
          fireEvent.mouseMove(document, { clientX: 50, clientY: 165 });
          await new Promise((resolve) => setTimeout(resolve, 150));
        });
        await act(async () => {
          fireEvent.mouseUp(document, { clientX: 50, clientY: 165 });
          // dnd-kit swallows the click that ends a drag for 50ms.
          await new Promise((resolve) => setTimeout(resolve, 80));
        });
        expect(actions.onMovePage).toHaveBeenCalledWith("g:0", "f:0", "after");
        // It holds the new order until the saved one arrives.
        expect(order()).toEqual(["f:0", "g:0", "f:1"]);
      } finally {
        boxes.mockRestore();
      }
    });

    it("says where carried pages land as a page move, several as one block", () => {
      expect(dropTarget(["a", "b", "c"], ["a"])).toEqual({ targetKey: "b", position: "before" });
      expect(dropTarget(["a", "b", "c"], ["c"])).toEqual({ targetKey: "b", position: "after" });
      expect(dropOrder(["a", "b", "c", "d"], "a", "c", ["a"])).toEqual(["b", "c", "a", "d"]);
      expect(dropOrder(["a", "b", "c", "d"], "a", "c", ["a", "d"])).toEqual(["b", "c", "a", "d"]);
      expect(dropOrder(["a", "b", "c", "d"], "d", "a", ["b", "d"])).toEqual(["b", "d", "a", "c"]);
      expect(dropTarget(["b", "d", "a", "c"], ["b", "d"])).toEqual({ targetKey: "a", position: "before" });
    });

    it("keeps the last page and shows save errors", () => {
      const onDismissError = vi.fn();
      render(
        <SheetsPanel
          entries={[entries[0]!]}
          activePageKey={null}
          thumbnails={{}}
          onThumbnailVisible={vi.fn()}
          onJump={vi.fn()}
          pageActions={{
            onMovePage: vi.fn(),
            onDeletePages: vi.fn(),
            error: "Could not save the page order. Try again.",
            onDismissError,
          }}
        />,
      );
      expect(screen.getByRole("alert").textContent).toContain("Could not save the page order");
      fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
      expect(onDismissError).toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Page 1 actions" }));
      expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveProperty("disabled", true);
    });
  });
});
