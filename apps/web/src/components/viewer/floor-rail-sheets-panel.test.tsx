// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import type { SheetEntry } from "./floor-rail-model";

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
  };
}

describe("SheetsPanel", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("selects returned copy keys even when the action starts on the old entries",async()=>{
    const before=[0,1].map(pageIndex=>sheet({key:`floor-1:${pageIndex}`,floorId:"floor-1",pageIndex,sheetNumber:pageIndex+1}));
    const copy=sheet({key:"floor-1:1000001",floorId:"floor-1",pageIndex:1000001,sheetNumber:2});
    const onPageAction=vi.fn(async()=>{dispatchWalkthroughEvent("walkthrough.pages.selection.changed",{walkthroughId:"one",pageKeys:[copy.key]});return true;});
    const panel=(entries:SheetEntry[])=><ViewerActiveStateProvider value={{walkthroughId:"one",isActive:true}}><SheetsPanel entries={entries} activePageKey="floor-1:0" thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={vi.fn()} onOrderChange={vi.fn()} onPageAction={onPageAction}/></ViewerActiveStateProvider>;
    const {rerender}=render(panel(before));
    fireEvent.click(screen.getByRole("button",{name:"Page 1 actions"}));
    fireEvent.click(screen.getByRole("menuitem",{name:"Duplicate"}));
    await waitFor(()=>expect(onPageAction).toHaveBeenCalled());
    rerender(panel([before[0],copy,{...before[1],sheetNumber:3}]));
    expect(screen.getByRole("button",{name:"Page 2"}).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button",{name:"Page 1"}).getAttribute("aria-pressed")).toBe("false");
    act(()=>dispatchWalkthroughEvent("walkthrough.pages.selection.changed",{walkthroughId:"other",pageKeys:["floor-1:0"]}));
    expect(screen.getByRole("button",{name:"Page 2"}).getAttribute("aria-pressed")).toBe("true");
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

  it("opens Survey page actions by right-click and persists cut/paste with stable keys", async () => {
    const onOrderChange = vi.fn().mockResolvedValue(true);
    const entries = [0, 1, 2].map((pageIndex) => sheet({ key: `floor-1:${pageIndex}`, floorId: "floor-1", pageIndex, sheetNumber: pageIndex + 1 }));
    render(<SheetsPanel entries={entries} activePageKey="floor-1:0" thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={vi.fn()} onOrderChange={onOrderChange} />);
    fireEvent.contextMenu(screen.getByRole("button", { name: "Page 1" }), { clientX: 80, clientY: 100 });
    let menu = screen.getByRole("menu", { name: "Page 1 actions" });
    expect(within(menu).getByRole("menuitem", { name: "Paste above" }).getAttribute("disabled")).not.toBeNull();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Cut" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 3 actions" }));
    menu = screen.getByRole("menu", { name: "Page 3 actions" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Paste below" }));
    await waitFor(() => expect(onOrderChange).toHaveBeenCalledWith(["floor-1:1", "floor-1:2", "floor-1:0"]));
  });

  it("deletes the selected page through the host and protects the last visible page",async()=>{
    const onPageAction=vi.fn().mockResolvedValue(true),onOrderChange=vi.fn().mockResolvedValue(true);
    const entries=[0,1].map(pageIndex=>sheet({key:`floor-1:${pageIndex}`,floorId:"floor-1",pageIndex,sheetNumber:pageIndex+1}));
    const {rerender}=render(<SheetsPanel entries={entries} activePageKey={null} thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={vi.fn()} onOrderChange={onOrderChange} onPageAction={onPageAction}/>);
    fireEvent.click(screen.getByRole("button",{name:"Page 2 actions"}));fireEvent.click(screen.getByRole("menuitem",{name:"Delete"}));
    await waitFor(()=>expect(onPageAction).toHaveBeenCalledWith("delete",["floor-1:1"]));
    rerender(<SheetsPanel entries={[entries[0]]} activePageKey={null} thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={vi.fn()} onOrderChange={onOrderChange} onPageAction={onPageAction}/>);
    fireEvent.click(screen.getByRole("button",{name:"Page 1 actions"}));expect(screen.getByRole("menuitem",{name:"Delete"}).hasAttribute("disabled")).toBe(true);
  });

  it("keeps page actions unavailable in readonly mode while preserving navigation", () => {
    const onJump = vi.fn();
    render(<SheetsPanel entries={[sheet({ key: "floor-1:0", floorId: "floor-1", sheetNumber: 1 })]} activePageKey={null} thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={onJump} />);
    const card = screen.getByRole("button", { name: "Page 1" });
    fireEvent.contextMenu(card);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.keyDown(card, { key: "Enter" });
    expect(onJump).toHaveBeenCalledWith("floor-1", 0);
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
});


it("anchors Source number and menu overlays inside each paper preview", () => {
  render(<SheetsPanel entries={[sheet({key:"floor:0",floorId:"floor",sheetNumber:1})]} activePageKey={null} thumbnails={{}} onThumbnailVisible={vi.fn()} onJump={vi.fn()} onOrderChange={vi.fn()}/>);
  const preview=document.querySelector("[data-page-preview]")!;
  expect(preview.querySelector("[data-page-number]")?.textContent).toBe("1");
  expect(preview.contains(screen.getByRole("button",{name:"Page 1 actions"}))).toBe(true);
  expect(preview.textContent).not.toContain("Loading");
});
