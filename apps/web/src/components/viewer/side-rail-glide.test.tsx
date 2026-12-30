// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";
import { FloorRail } from "./floor-rail";
import { PANEL_EXIT_MS } from "./use-exit-presence";

// The left rail's own panels load PDFs and talk to the server; this file is
// about the rail's frame, so each panel is a stub.
vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <div>Search body</div> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <div>Bookmarks body</div> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => <div>Markups body</div> }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => <div>Comments body</div> }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => <div>Layers body</div> }));
vi.mock("./sync-status-rail", () => ({ SyncStatusRailFoot: () => null }));
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({
    caches: { pdf: new Map(), pageText: new Map() },
    thumbnails: {},
    handleThumbnailVisible: () => {},
  }),
}));
vi.mock("./floor-rail-model", () => ({
  deriveSheetEntries: () => [{ key: "f:0", floorId: "f", pageIndex: 0, sheetNumber: 1, title: "Sheet 1" }],
}));

const globals = readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8");

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function rightRail(open: boolean) {
  return (
    <GlobalWorkspaceRail open={open} activeTab="notes" onOpenChange={vi.fn()} onSelectTab={vi.fn()}>
      <div>Notes body</div>
    </GlobalWorkspaceRail>
  );
}

function leftRail() {
  return (
    <FloorRail
      walkthroughId="w"
      floors={[]}
      nodes={[]}
      pdfPageCounts={{}}
      activePageKey={null}
      searchResults={[]}
      activeSearchResultId={null}
      onSearchResultsChange={vi.fn()}
      onActiveSearchResultChange={vi.fn()}
      onJump={vi.fn()}
      onJumpToSearchResult={vi.fn()}
    />
  );
}

describe("right Notes rail closes in one glide (KAL-865)", () => {
  it("keeps the closing body drawn and inert until the panel time ends", () => {
    const { rerender } = render(rightRail(true));
    rerender(rightRail(false));

    const aside = screen.getByTestId("global-workspace-panel");
    const body = screen.getByTestId("global-workspace-body");
    expect(screen.getByText("Notes body")).toBeTruthy();
    expect(body.hasAttribute("inert")).toBe(true);
    expect(aside.hasAttribute("data-leaving")).toBe(true);
    // Still drawn on a phone while it slides out.
    expect(aside.className).not.toContain("phone:hidden");

    act(() => {
      vi.advanceTimersByTime(PANEL_EXIT_MS);
    });
    expect(screen.queryByText("Notes body")).toBeNull();
    expect(aside.hasAttribute("data-leaving")).toBe(false);
    expect(aside.className).toContain("phone:hidden");
  });

  it("keeps the body at the full panel width so it never rewraps mid-glide", () => {
    render(rightRail(true));
    const body = screen.getByTestId("global-workspace-body");
    expect(body.className).toContain("overflow-hidden");
    // A fixed width (never the rail's own), capped to the screen (#1096).
    expect((body.firstElementChild as HTMLElement).className).toContain("desk:w-[min(320px,calc(100vw-96px))]");
  });

  it("leaves the phone toggle under the rail while the rail slides in over it", () => {
    const { rerender } = render(rightRail(false));
    rerender(rightRail(true));
    expect(screen.getByTestId("phone-right-rail-toggle")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(PANEL_EXIT_MS);
    });
    expect(screen.queryByTestId("phone-right-rail-toggle")).toBeNull();
  });
});

describe("left Pages rail closes in one glide (KAL-865)", () => {
  it("keeps the panel's contents drawn and inert while the rail folds shut", async () => {
    render(leftRail());
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    const panel = screen.getByTestId("floor-rail-panel");
    expect(panel.className).toContain("flex");
    expect(panel.hasAttribute("inert")).toBe(false);
    // The contents keep the full panel width while the rail narrows.
    expect((panel.firstElementChild as HTMLElement).className).toContain("desk:w-[319px]");

    fireEvent.click(screen.getByRole("button", { name: "Close Pages" }));
    const rail = screen.getByTestId("floor-rail");
    expect(panel.className).not.toMatch(/(^| )hidden( |$)/);
    expect(panel.hasAttribute("inert")).toBe(true);
    expect(rail.hasAttribute("data-leaving")).toBe(true);
    expect(rail.className).not.toContain("phone:hidden");

    act(() => {
      vi.advanceTimersByTime(PANEL_EXIT_MS);
    });
    expect(panel.className).toMatch(/(^| )hidden( |$)/);
    // The strip stays on a phone too: Survey's slim rail (phone-rail-look.ts).
    expect(rail.className).not.toContain("phone:hidden");
  });
});

describe("phone rails slide on the panel time (KAL-865)", () => {
  it("slides each rail in from its own edge and back out, transform only", () => {
    const phone = globals.match(/@media screen and \(max-device-width: 599px\) and \(pointer: coarse\), screen and \(max-device-height: 599px\) and \(pointer: coarse\), screen and \(max-device-width: 599px\) and \(hover: none\), screen and \(max-device-height: 599px\) and \(hover: none\), screen and \(max-device-width: 599px\) and \(any-pointer: coarse\) and \(max-device-aspect-ratio: 5\/9\), screen and \(max-device-height: 599px\) and \(any-pointer: coarse\) and \(min-device-aspect-ratio: 9\/5\) \{\n {2}\[data-phone-rail[\s\S]*?\n\}/)?.[0] ?? "";
    expect(phone).toContain('[data-phone-rail="left"][data-open="true"] {\n    animation: wt-rail-in-left var(--motion-panel) var(--ease-out);');
    expect(phone).toContain('[data-phone-rail="right"][data-open="true"] {\n    animation: wt-rail-in-right var(--motion-panel) var(--ease-out);');
    // Leaving is a little faster, on the ease-in curve (KAL-945 m2).
    expect(phone).toContain("animation: wt-rail-out-left var(--motion-panel-exit) var(--ease-in) forwards;");
    expect(phone).toContain("animation: wt-rail-out-right var(--motion-panel-exit) var(--ease-in) forwards;");
    for (const name of ["wt-rail-in-left", "wt-rail-out-left", "wt-rail-in-right", "wt-rail-out-right"]) {
      const frames = globals.match(new RegExp(`@keyframes ${name} \\{[\\s\\S]*?\\n\\}`))?.[0] ?? "";
      expect(frames, name).toMatch(/translate: -?100% 0;/);
      expect(frames, name).not.toMatch(/\b(left|right|width):/);
    }
  });

  // #911: none of them animates width or right any more. Each takes its new
  // size or place at once and is marked for the panel glide, which plays the
  // move on the panel time (panel-glide-911.test.tsx checks each glide).
  it("holds the Notes slot still and moves the pin sidebar and Properties on the panel glide, never width or right", () => {
    const viewer = readFileSync(path.resolve(__dirname, "walkthrough-viewer.tsx"), "utf8");
    const slot = viewer.match(/id=\{notesRailRootId\}[\s\S]*?\/>/)?.[0] ?? "";
    // The panel slides over the page by itself; the slot paints only the strip.
    expect(slot).not.toContain("data-panel-glide");
    expect(slot).toContain("w-[var(--notes-rail-width,0px)] [background:linear-gradient(var(--bg-canvas),var(--bg-canvas))_right/48px_100%_no-repeat] [clip-path:inset(-9999px_0px_-9999px_-9999px)] phone:[clip-path:none]");
    expect(slot).not.toMatch(/transition-\[width\]|overflow-hidden/);
    const sidebar = viewer.match(/id=\{pinSidebarRootId\}[\s\S]*?\/>/)?.[0] ?? "";
    expect(sidebar).toContain('data-panel-glide="move"');
    expect(sidebar).toContain("right-[var(--notes-rail-width,0px)] z-[80]");
    expect(sidebar).not.toMatch(/transition-\[right\]/);
    const properties = readFileSync(path.resolve(__dirname, "properties-panel/properties-panel.tsx"), "utf8");
    const aside = properties.match(/data-testid="properties-panel"[\s\S]*?className="[^"]*"/)?.[0] ?? "";
    expect(aside).toContain('data-panel-glide="move"');
    expect(aside).toContain("right-[calc(var(--notes-rail-width,48px)+10px)]");
    expect(aside).not.toMatch(/transition-\[right\]/);
  });
});
