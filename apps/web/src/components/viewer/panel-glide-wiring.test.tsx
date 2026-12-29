// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeAnimations, setReducedMotion } from "@/test/fake-animations";
import { PANEL_GLIDE_ID } from "@/lib/panel-glide";
import type { NodeRecord } from "@/lib/walkthroughs";

// The left rail's panels load PDFs and talk to the server; this file is
// about how the rails and the drawing beside them move, so each is a stub.
vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <div>Pages body</div> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => null }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => null }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => null }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => null }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => null }));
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
vi.mock("./pin-layer/deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null }));
vi.mock("./pin-layer/media-carousel", () => ({ MediaCarousel: () => null }));
vi.mock("./pin-layer/audio-carousel", () => ({ AudioCarousel: () => null }));
vi.mock("@/app/actions/node-actions", () => ({
  deleteNodeAction: vi.fn(),
  updateNodeAction: vi.fn(async () => ({ ok: true })),
  upsertNodeNotesAction: vi.fn(async () => ({ ok: true })),
  upsertWalkthroughNotesAction: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(async () => ({ ok: true, signedReadUrl: "/m" })),
}));
vi.mock("@/lib/pin-media", () => ({ uploadPinMedia: vi.fn(async () => ({ ok: true })) }));

import { FloorRail } from "./floor-rail";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";
import { PinSidebar } from "./pin-layer/pin-sidebar";
import { PANEL_EXIT_MS } from "./use-exit-presence";
import { railHoldsOpenWidth } from "./rail-open-width";

const source = (file: string) => readFileSync(path.resolve(__dirname, file), "utf8");

/** jsdom lays nothing out: the node reports the box `place()` gives it now. */
function placed(node: HTMLElement, place: () => { left: number; width: number }) {
  node.getBoundingClientRect = () => {
    const { left, width } = place();
    return { left, top: 300, width, height: 140, right: left + width, bottom: 440, x: left, y: 300, toJSON() {} } as DOMRect;
  };
  return node;
}

let fake: ReturnType<typeof installFakeAnimations>;

beforeEach(() => {
  setReducedMotion(false);
  vi.useFakeTimers();
  fake = installFakeAnimations();
});

afterEach(() => {
  cleanup();
  fake.restore();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

function workspaceRail(open: boolean) {
  return (
    <GlobalWorkspaceRail open={open} activeTab="notes" onOpenChange={vi.fn()} onSelectTab={vi.fn()}>
      <div>Notes body</div>
    </GlobalWorkspaceRail>
  );
}

describe("the right rail never animates its width (#907)", () => {
  it("opens at its full width at once and slides the panel out from under the strip as one sheet, as Survey's", () => {
    const { rerender } = render(workspaceRail(false));
    rerender(workspaceRail(true));
    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.className).not.toMatch(/transition-\[width\]/);
    expect(aside.style.width).toBe("368px");
    expect(screen.getByTestId("global-workspace-body").dataset.panelSlide).toBe("right-in");
  });

  it("closing, slides the panel back under the strip, then takes the strip's width", () => {
    const { rerender } = render(workspaceRail(true));
    // One that was open from the start is simply there.
    expect(screen.getByTestId("global-workspace-body").dataset.panelSlide).toBeUndefined();
    rerender(workspaceRail(false));
    const aside = screen.getByTestId("global-workspace-panel");
    expect(aside.style.width).toBe("368px");
    expect(screen.getByTestId("global-workspace-body").dataset.panelSlide).toBe("right-out");
    act(() => {
      vi.advanceTimersByTime(PANEL_EXIT_MS);
    });
    expect(aside.style.width).toBe("48px");
  });

  it("slides on Survey's own keyframes, by the names its page engine looks for", () => {
    const css = source("side-panel-slide.css");
    const survey = source("../../vendor/survey-viewer/src/components/PdfjsViewerContainer.jsx");
    for (const name of ["leftRailPanelIn", "leftRailPanelOut", "surveyRailExpand", "surveyRailCollapse"]) {
      expect(css).toContain(`@keyframes ${name} {`);
      expect(css).toContain(`animation: ${name} var(--motion-panel) var(--ease-out)`);
      expect(survey).toContain(`'${name}'`);
    }
  });

  it("closes at once under Reduce motion", () => {
    setReducedMotion(true);
    const { rerender } = render(workspaceRail(true));
    rerender(workspaceRail(false));
    expect(screen.getByTestId("global-workspace-panel").style.width).toBe("48px");
    expect(railHoldsOpenWidth(false, true)).toBe(false);
  });
});

describe("the left rail pushes the drawing over in one glide (#907)", () => {
  function mount() {
    const scope = document.createElement("div");
    scope.setAttribute("data-viewer-scope", "");
    document.body.appendChild(scope);
    const utils = render(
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
      />,
      { container: scope.appendChild(document.createElement("div")) },
    );
    const column = scope.appendChild(document.createElement("div"));
    column.setAttribute("data-panel-glide-host", "");
    const dock = column.appendChild(document.createElement("div"));
    dock.setAttribute("data-panel-glide", "move");
    // The dock sits 8px into the column, which starts where the slot ends.
    const slot = () => screen.getByTestId("floor-rail-slot");
    placed(dock, () => {
      const s = slot();
      const width = s.style.width ? Number.parseFloat(s.style.width) : /(^| )w-12( |$)/.test(s.className) ? 48 : 368;
      return { left: width + 8, width: 40 };
    });
    return { ...utils, dock, column };
  }

  it("gives the slot its new width at once and slides the column's contents from their old place", async () => {
    const { dock, column } = mount();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    expect(screen.getByTestId("floor-rail-slot").className).not.toMatch(/transition-\[width\]/);
    expect(screen.getByTestId("floor-rail-slot").style.width).toBe("");
    expect(fake.on(dock)[0].keyframes).toEqual([{ translate: "-320px 0px" }, { translate: "0px 0px" }]);
    expect(column.style.overflowClipMargin).toBe("320px");
    // The drawing glides on the panel time and curve, the same ones the
    // panel's slide below takes (#958).
    expect(fake.on(dock)[0].options).toMatchObject({ duration: 200, easing: "cubic-bezier(0.33, 1, 0.68, 1)", id: PANEL_GLIDE_ID });
    // The panel slides out from under the strip as one sheet, never a width change.
    const rail = screen.getByTestId("floor-rail");
    expect(rail.className).not.toMatch(/transition-\[width\]/);
    expect(rail.style.width).toBe("368px");
    expect(screen.getByTestId("floor-rail-panel").dataset.panelSlide).toBe("left-in");
    // The page engine runs on under the open panel by this much.
    expect(document.querySelector<HTMLElement>("[data-viewer-scope]")!.style.getPropertyValue("--left-panel-width")).toBe("320px");
  });

  // KAL-1054: measured with the strip's old width but the engine's new room,
  // the engine's box stood 320 px too wide, lost its scroll, and the page leapt.
  it("never measures with the slot's width and the engine's room out of step", async () => {
    window.localStorage.clear(); // the rail opens as it was left
    const { dock } = mount();
    await act(async () => {});
    const scope = document.querySelector<HTMLElement>("[data-viewer-scope]")!;
    const seen: string[] = [];
    placed(dock, () => {
      const slot = screen.getByTestId("floor-rail-slot");
      const width = slot.style.width ? Number.parseFloat(slot.style.width) : /(^| )w-12( |$)/.test(slot.className) ? 48 : 368;
      seen.push(`${width} ${scope.style.getPropertyValue("--left-panel-width") || "0px"}`);
      return { left: width + 8, width: 40 };
    });
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    expect([...new Set(seen)]).toEqual(["48 0px", "368 320px"]);
    seen.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    expect([...new Set(seen)]).toEqual(["368 320px", "48 0px"]);
    expect(scope.style.getPropertyValue("--left-panel-width")).toBe("");
  });

  it("closing, slides the panel back under the strip while the rail keeps its width", async () => {
    const { dock } = mount();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Pages" }));
    const rail = screen.getByTestId("floor-rail");
    const panel = screen.getByTestId("floor-rail-panel");
    expect(rail.style.width).toBe("368px");
    const back = fake.on(dock).at(-1)!;
    expect(back.keyframes).toEqual([{ translate: "320px 0px" }, { translate: "0px 0px" }]);
    expect(back.options).toMatchObject({ duration: 200, easing: "cubic-bezier(0.33, 1, 0.68, 1)", id: PANEL_GLIDE_ID });
    expect(panel.dataset.panelSlide).toBe("left-out");
    expect(document.querySelector<HTMLElement>("[data-viewer-scope]")!.style.getPropertyValue("--left-panel-width")).toBe("");
    act(() => {
      vi.advanceTimersByTime(PANEL_EXIT_MS);
    });
    expect(rail.style.width).toBe("48px");
  });

  it("under Reduce motion, opens and shuts Pages at once: no glide, and the slide takes no time", async () => {
    setReducedMotion(true);
    const { dock } = mount();
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Pages" }));
    const rail = screen.getByTestId("floor-rail");
    const panel = screen.getByTestId("floor-rail-panel");
    expect(rail.style.width).toBe("368px");
    expect(fake.on(dock)).toHaveLength(0);
    // The slide's time is the panel time, which Reduce motion sets to 0.
    expect(panel.dataset.panelSlide).toBe("left-in");
    expect(source("side-panel-slide.css")).toMatch(/prefers-reduced-motion: reduce\) \{\s*\[data-panel-slide\] \{ animation: none; \}/);
    const reduce = source("../../app/globals.css").match(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{[^}]*\}/)?.[0] ?? "";
    expect(reduce).toContain("--motion-panel: 0ms;");

    fireEvent.click(screen.getByRole("button", { name: "Close Pages" }));
    expect(rail.style.width).toBe("48px");
    expect(fake.on(dock)).toHaveLength(0);
  });
});

const node: NodeRecord = {
  id: "node-1",
  floor_id: "floor-1",
  title: "C-1-01",
  pageIndex: 0,
  xPct: 0.5,
  yPct: 0.5,
  updated_at: "2026-12-01T00:00:00Z",
};

describe("the Node side panel moves the chrome in one glide (#907)", () => {
  function Sidebar({ open }: { open: boolean }) {
    return (
      <PinSidebar
        walkthroughId="w"
        open={open}
        node={open ? node : null}
        notes={null}
        nodeMedia={[]}
        nodeAudio={[]}
        dispatch={vi.fn()}
        portalRootId="viewer-pin-sidebar-root-w"
      />
    );
  }

  it("takes its room at once and glides what it moves from the old place, both ways", async () => {
    const scope = document.createElement("div");
    scope.setAttribute("data-viewer-scope", "");
    const root = scope.appendChild(document.createElement("div"));
    root.id = "viewer-pin-sidebar-root-w";
    const zoom = scope.appendChild(document.createElement("div"));
    zoom.setAttribute("data-panel-glide", "move");
    placed(zoom, () => ({ left: 1100 - (Number.parseFloat(scope.style.getPropertyValue("--pin-sidebar-width")) || 0), width: 120 }));
    document.body.appendChild(scope);

    const view = render(<Sidebar open={false} />);
    await act(async () => {});
    view.rerender(<Sidebar open />);
    expect(scope.style.getPropertyValue("--pin-sidebar-width")).toBe("380px");
    expect(fake.on(zoom).at(-1)!.keyframes[0]).toEqual({ translate: "380px 0px" });

    view.rerender(<Sidebar open={false} />);
    expect(scope.style.getPropertyValue("--pin-sidebar-width")).toBe("");
    expect(fake.on(zoom).at(-1)!.keyframes[0]).toEqual({ translate: "-380px 0px" });
  });
});

describe("no viewer panel animates a layout property (#907)", () => {
  const LAYOUT_TRANSITION = /transition-\[(?:[^\]]*,)?(?:right|left|width|height|top|bottom)(?:,[^\]]*)?\]|transition-all\b/;

  it("leaves no layout transition in the rails, the dock, the zoom controls or the pill", () => {
    for (const file of [
      "floor-rail.tsx",
      "pin-layer/global-workspace-rail.tsx",
      "pinned-tools-dock.tsx",
      "zoom-controls.tsx",
    ]) {
      expect(source(file), file).not.toMatch(LAYOUT_TRANSITION);
    }
    // Floating zoom controls step aside for the panels on a transform.
    expect(source("zoom-controls.tsx")).toContain(
      "right-8 z-20",
    );
    expect(source("zoom-controls.tsx")).toContain(
      "translate-x-[calc(-1*(var(--notes-rail-width,0px)+var(--pin-sidebar-width,0px)+var(--properties-dock-width,0px)))] transition-[translate] duration-[var(--motion-panel)] ease-[var(--ease-out)]",
    );
    const pill = source("markup-chrome.css").match(/\.document-view-pill-wrap \{[\s\S]*?\n\}/)?.[0] ?? "";
    expect(pill).toContain("transition: translate var(--motion-panel) var(--ease-out);");
    expect(pill).not.toMatch(/transition:[^;]*\b(right|bottom)\b/);
  });

  it("clips the drawing's viewport with clip-path and moves the tool row on translate", () => {
    const viewer = source("walkthrough-viewer.tsx");
    const viewport = viewer.match(/data-testid="viewer-viewport"[\s\S]*?className=\{`([^`$]*)/)?.[1] ?? "";
    expect(viewport).toContain("[clip-path:inset(0)]");
    expect(viewport).not.toMatch(LAYOUT_TRANSITION);
    expect(viewport).not.toMatch(/(^| )overflow-clip( |$)/);
    const subrow = viewer.match(/data-testid="viewer-tool-subrow-slot"[\s\S]*?className="([^"]*)"/)?.[1] ?? "";
    expect(subrow).not.toMatch(LAYOUT_TRANSITION);
    expect(viewer).toMatch(/data-testid="viewer-tool-subrow-slot"[\s\S]*?data-panel-glide="move"/);
  });
});
