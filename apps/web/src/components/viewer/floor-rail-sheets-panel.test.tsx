// @vitest-environment jsdom

import { act, cleanup, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SheetsPanel,
  dropTarget,
  previewMove,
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

    it("moves and deletes pages from the page menu", () => {
      const actions = renderWithActions();
      // Survey's page button: 44px on a phone (#684).
      expect(screen.getByRole("button", { name: "Page 2 actions" }).className).toContain("phone:h-11");
      fireEvent.click(screen.getByRole("button", { name: "Page 2 actions" }));
      fireEvent.click(screen.getByRole("menuitem", { name: "Move up" }));
      expect(actions.onMovePage).toHaveBeenCalledWith("f:1", "f:0", "before");

      fireEvent.contextMenu(document.querySelector<HTMLElement>('[data-sheet-key="f:0"]')!);
      expect(screen.getByRole("menuitem", { name: "Move up" })).toHaveProperty("disabled", true);
      fireEvent.click(screen.getByRole("menuitem", { name: "Move down" }));
      expect(actions.onMovePage).toHaveBeenCalledWith("f:0", "f:1", "after");

      fireEvent.click(screen.getByRole("button", { name: "Page 3 actions" }));
      expect(screen.getByRole("menuitem", { name: "Move down" })).toHaveProperty("disabled", true);
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
      expect(actions.onDeletePages).toHaveBeenCalledWith(["g:0"]);
      expect(screen.queryByRole("menu")).toBeNull();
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
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(onRevised).toHaveBeenCalled());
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

    it("opens the page menu with finger-sized rows on a long press, without jumping", () => {
      vi.useFakeTimers();
      try {
        const onJump = vi.fn();
        render(
          <SheetsPanel
            entries={entries}
            activePageKey={null}
            thumbnails={{}}
            onThumbnailVisible={vi.fn()}
            onJump={onJump}
            pageActions={{ onMovePage: vi.fn(), onDeletePages: vi.fn() }}
          />,
        );
        const card = document.querySelector<HTMLElement>('[data-sheet-key="f:1"]')!;
        // jsdom has no PointerEvent, so give the generic event its pointer fields.
        const pointer = (type: "pointerDown" | "pointerUp", fields: Record<string, unknown>) => {
          const event = createEvent[type](card);
          for (const [name, value] of Object.entries({ pointerId: 7, isPrimary: true, clientX: 40, clientY: 60, ...fields })) {
            Object.defineProperty(event, name, { value });
          }
          fireEvent(card, event);
        };
        pointer("pointerDown", { pointerType: "mouse" });
        act(() => vi.advanceTimersByTime(1000));
        expect(screen.queryByRole("menu")).toBeNull();

        pointer("pointerDown", { pointerType: "touch" });
        act(() => vi.advanceTimersByTime(379));
        expect(screen.queryByRole("menu")).toBeNull();
        act(() => vi.advanceTimersByTime(1));
        const menu = screen.getByRole("menu", { name: "Page 2" });
        expect(menu.hasAttribute("data-touch-menu")).toBe(true);
        pointer("pointerUp", { pointerType: "touch" });
        fireEvent.click(card);
        expect(onJump).not.toHaveBeenCalled();
        // The next tap jumps as usual.
        fireEvent.click(card);
        expect(onJump).toHaveBeenCalledWith("f", 1);
      } finally {
        vi.useRealTimers();
      }
    });

    it("opens a gap as a page is dragged and drops it there", () => {
      const actions = renderWithActions();
      const source = document.querySelector<HTMLElement>('[data-sheet-key="g:0"]')!;
      const target = document.querySelector<HTMLElement>('[data-sheet-card="f:0"]')!;
      const list = screen.getByTestId("sheets-list");
      target.getBoundingClientRect = () =>
        ({ top: 100, height: 100, bottom: 200, left: 0, right: 100, width: 100, x: 0, y: 100, toJSON() {} }) as DOMRect;
      const dataTransfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
      const order = () =>
        [...list.querySelectorAll<HTMLElement>("[data-sheet-card]")].map((card) => card.dataset.sheetCard);
      // jsdom has no DragEvent, so give the generic event its pointer row.
      const dragOver = (clientY: number) => {
        const event = createEvent.dragOver(target, { dataTransfer });
        Object.defineProperty(event, "clientY", { value: clientY });
        fireEvent(target, event);
      };
      fireEvent.dragStart(source, { dataTransfer });
      // The held page lifts, with no see-through copy.
      expect(source.hasAttribute("data-drag-lifted")).toBe(true);
      expect(source.className).not.toContain("opacity");
      dragOver(120);
      expect(order()).toEqual(["g:0", "f:0", "f:1"]);
      dragOver(180);
      expect(order()).toEqual(["f:0", "g:0", "f:1"]);
      // No drop line: the gap is the cue.
      expect(list.querySelector("[data-drop-position]")).toBeNull();
      fireEvent.drop(list, { dataTransfer });
      expect(actions.onMovePage).toHaveBeenCalledWith("g:0", "f:0", "after");
      // It holds the new order until the saved one arrives.
      expect(order()).toEqual(["f:0", "g:0", "f:1"]);
    });

    it("puts the page back when a drag is cancelled", () => {
      const actions = renderWithActions();
      const source = document.querySelector<HTMLElement>('[data-sheet-key="g:0"]')!;
      const target = document.querySelector<HTMLElement>('[data-sheet-card="f:0"]')!;
      const list = screen.getByTestId("sheets-list");
      target.getBoundingClientRect = () =>
        ({ top: 100, height: 100, bottom: 200, left: 0, right: 100, width: 100, x: 0, y: 100, toJSON() {} }) as DOMRect;
      const dataTransfer = { setData: vi.fn(), effectAllowed: "", dropEffect: "" };
      fireEvent.dragStart(source, { dataTransfer });
      const event = createEvent.dragOver(target, { dataTransfer });
      Object.defineProperty(event, "clientY", { value: 120 });
      fireEvent(target, event);
      // Escape: the browser ends the drag with no drop effect.
      fireEvent.dragEnd(source, { dataTransfer: { dropEffect: "none" } });
      const order = [...list.querySelectorAll<HTMLElement>("[data-sheet-card]")].map(
        (card) => card.dataset.sheetCard,
      );
      expect(order).toEqual(["f:0", "f:1", "g:0"]);
      expect(source.hasAttribute("data-drag-lifted")).toBe(false);
      expect(actions.onMovePage).not.toHaveBeenCalled();
    });

    it("says where a dragged page lands as a page move", () => {
      expect(dropTarget(["a", "b", "c"], "a")).toEqual({ targetKey: "b", position: "before" });
      expect(dropTarget(["a", "b", "c"], "c")).toEqual({ targetKey: "b", position: "after" });
      expect(previewMove(["a", "b", "c"], "c", "a", "before")).toEqual(["c", "a", "b"]);
      expect(previewMove(["a", "b", "c"], "a", "c", "after")).toEqual(["b", "c", "a"]);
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
