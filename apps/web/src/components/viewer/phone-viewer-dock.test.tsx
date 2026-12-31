// @vitest-environment jsdom
// KAL-948 ("Move the button too"): on a phone the hub sheet opens from a pill
// on Survey's bottom dock (MobilePdfViewerChrome.jsx MobilePdfViewerDock,
// AppShell toggleMobileDocumentHub), on the tab used last; the right button
// opens the workspace (Survey's opens its own work panel); sheets stand on
// the dock. A desk has no dock.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { FloorRail } from "./floor-rail";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";
import { GlobalWorkspaceRail } from "./pin-layer/global-workspace-rail";
import { GlobalWorkspacePanel } from "./pin-layer/global-workspace-panel";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import {
  publishPhoneDockWorkspace,
  readPhoneDockHub,
  readPhoneDockRecordPlace,
  registerPhoneDock,
  resetPhoneDockStore,
} from "./phone-dock-store";

const seen = vi.hoisted(() => ({ requestShow: null as null | (() => void) }));

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => <p>Page list</p> }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => null }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => <p>Bookmark list</p> }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => null }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => null }));
vi.mock("./floor-rail-comments-panel", async () => {
  const { useEffect } = await import("react");
  return {
    CommentsPanel: ({ onRequestShow }: { onRequestShow: () => void }) => {
      useEffect(() => {
        seen.requestShow = onRequestShow;
      }, [onRequestShow]);
      return <p>Comment thread</p>;
    },
  };
});
// The workspace panel's heavy parts: only its open and close wiring is under test.
vi.mock("./pin-layer/use-global-workspace-audio", () => ({
  useGlobalWorkspaceAudio: () => ({ audioTab: {}, completedRecordings: [], recordingIndex: 0 }),
}));
vi.mock("./pin-layer/use-global-workspace-notes", () => ({
  useGlobalWorkspaceNotes: () => ({ content: null, handleNotesChange: () => {}, conflict: null }),
}));
vi.mock("./pin-layer/deferred-tiptap-editor", () => ({ DeferredTipTapEditor: () => null, loadNotesEditor: async () => {} }));
vi.mock("./pin-layer/global-workspace-media-tab", () => ({ GlobalWorkspaceMediaTab: () => <p>Media tab</p> }));
vi.mock("./pin-layer/global-workspace-audio-tab", () => ({ GlobalWorkspaceAudioTab: () => null }));
vi.mock("./pin-layer/global-workspace-meeting-notes-tab", () => ({ GlobalWorkspaceMeetingNotesTab: () => null }));
vi.mock("./pin-layer/global-workspace-pending-recordings", () => ({ GlobalWorkspacePendingRecordings: () => null }));
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({ caches: { pdf: {}, pageText: {} }, thumbnails: {}, handleThumbnailVisible: () => {} }),
}));

function setPhone(phone: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: phone && (query === PHONE_LAYOUT_MEDIA || query.includes("max-device-width: 599px")),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

function rail() {
  return (
    <ViewerActiveStateProvider value={{ walkthroughId: "w", isActive: true }}>
      <ViewerModeProvider value={{ mode: "edit" }}>
        <FloorRail
          walkthroughId="w"
          floors={[{
            id: "f", level_index: 0, name: "Floor", active_asset_id: "a",
            floor_assets: [{
              id: "a", kind: "floor_plan", format: "pdf", storage_path: "plan.pdf",
              original_filename: "plan.pdf", width: 800, height: 400,
            }],
          }]}
          nodes={[]}
          pdfPageCounts={{ f: 2 }}
          activePageKey="f:0"
          searchResults={[]}
          activeSearchResultId={null}
          onSearchResultsChange={vi.fn()}
          onActiveSearchResultChange={vi.fn()}
          onJump={vi.fn()}
          onJumpToSearchResult={vi.fn()}
        />
      </ViewerModeProvider>
    </ViewerActiveStateProvider>
  );
}

const pill = () => screen.getByTestId("phone-dock-hub");
const hub = () => screen.getByTestId("floor-rail-sheet");
const hubOpen = () => screen.getByTestId("floor-rail").dataset.open === "true";

async function press(element: HTMLElement) {
  fireEvent.click(element);
  await act(async () => {});
}

beforeEach(() => {
  seen.requestShow = null;
});

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  resetPhoneDockStore();
  vi.unstubAllGlobals();
});

describe("on a phone", () => {
  beforeEach(() => setPhone(true));

  it("draws the dock on the page's body, with the hub pill in the middle, and marks the page while it shows", () => {
    const { unmount } = render(rail());
    const dock = screen.getByRole("navigation", { name: "Document panels" });
    expect(dock.parentElement).toBe(document.body);
    expect(dock.className).toBe("phone-viewer-dock mobile-pdf-dock");
    expect(pill().getAttribute("aria-label")).toBe("Open pages, search, and bookmarks");
    expect(pill().getAttribute("aria-expanded")).toBe("false");
    expect(pill().textContent).toBe("Pages");
    expect(document.documentElement.hasAttribute("data-phone-dock")).toBe(true);
    // Its right place holds Recording (recording-dock-control.tsx).
    expect(dock.lastElementChild).toBe(screen.getByTestId("phone-dock-record"));
    expect(readPhoneDockRecordPlace("w")).toBe(screen.getByTestId("phone-dock-record"));
    expect(dock.dataset.walkthroughId).toBe("w");
    unmount();
    expect(readPhoneDockRecordPlace("w")).toBeNull();
    expect(document.documentElement.hasAttribute("data-phone-dock")).toBe(false);
  });

  it("opens and shuts the hub from the pill, which reads as open while the sheet is up", async () => {
    render(rail());
    await press(pill());
    expect(hubOpen()).toBe(true);
    expect(hub().hidden).toBe(false);
    expect(pill().getAttribute("aria-expanded")).toBe("true");
    // No highlight, as Survey's dock (owner 2026-10-01).
    expect(pill().hasAttribute("data-open")).toBe(false);
    await press(pill());
    expect(hubOpen()).toBe(false);
    expect(pill().getAttribute("aria-expanded")).toBe("false");
  });

  it("opens again on the tab used last, and names it on the pill", async () => {
    render(rail());
    await press(pill());
    await press(within(hub()).getByRole("button", { name: "Bookmarks" }));
    expect(pill().textContent).toBe("Bookmarks");
    await press(pill());
    expect(hubOpen()).toBe(false);
    await press(pill());
    expect(within(hub()).getByRole("button", { name: "Bookmarks" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("still opens Comments when the panel asks, and the pill follows", async () => {
    render(rail());
    await act(async () => {
      seen.requestShow?.();
    });
    expect(hubOpen()).toBe(true);
    // Comments is a view of Annotations on a phone (KAL-1064).
    expect(pill().textContent).toBe("Annotations");
  });

  it("opens the workspace from the left button, one sheet at a time", async () => {
    render(rail());
    const workspace = { open: false, setOpen: vi.fn((open: boolean) => {
      act(() => publishPhoneDockWorkspace("w", { ...workspace, open }));
    }) };
    act(() => publishPhoneDockWorkspace("w", workspace));
    const notes = screen.getByRole("button", { name: "Open notes and workspace" });
    expect(notes.getAttribute("aria-expanded")).toBe("false");
    expect(notes.compareDocumentPosition(pill()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The hub is up: the workspace takes its place.
    await press(pill());
    expect(hubOpen()).toBe(true);
    await press(notes);
    expect(workspace.setOpen).toHaveBeenLastCalledWith(true);
    expect(hubOpen()).toBe(false);
    const open = screen.getByRole("button", { name: "Open notes and workspace" });
    expect(open.getAttribute("aria-expanded")).toBe("true");
    // The workspace is up: the pill shuts it and opens the hub.
    await press(pill());
    expect(workspace.setOpen).toHaveBeenLastCalledWith(false);
    expect(hubOpen()).toBe(true);
  });

  it("shuts the workspace when Comments asks to open (one sheet at a time)", async () => {
    render(rail());
    const workspace = { open: true, setOpen: vi.fn((open: boolean) => {
      act(() => publishPhoneDockWorkspace("w", { ...workspace, open }));
    }) };
    act(() => publishPhoneDockWorkspace("w", workspace));
    await act(async () => {
      seen.requestShow?.();
    });
    expect(workspace.setOpen).toHaveBeenCalledWith(false);
    expect(hubOpen()).toBe(true);
    expect(screen.getByRole("button", { name: "Open notes and workspace" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("shuts the hub when the workspace opens for a node's media", async () => {
    const root = document.createElement("div");
    root.id = "test-notes-rail-root";
    document.body.appendChild(root);
    const dispatch = vi.fn();
    function Both() {
      return (
        <>
          {rail()}
          <GlobalWorkspacePanel
            walkthroughId="w"
            open={false}
            notes={null}
            globalMedia={[]}
            dispatch={dispatch}
            audioRecordings={[]}
            latestCompletedRecording={null}
            hasActiveRecording={false}
            transcripts={[]}
            transcriptCues={[]}
            transcriptInsights={[]}
            actionItems={[]}
            portalRootId="test-notes-rail-root"
          />
        </>
      );
    }
    render(<Both />);
    await act(async () => {});
    await press(pill());
    expect(hubOpen()).toBe(true);
    expect(readPhoneDockHub("w")?.open).toBe(true);
    await act(async () => {
      dispatchWalkthroughEvent("walkthrough.global-media.open", { walkthroughId: "w" });
    });
    expect(hubOpen()).toBe(false);
    expect(dispatch).toHaveBeenCalledWith({ type: "DRAWER_TOGGLED", force: true });
    root.remove();
  });

  it("shows no workspace button when the walk has no workspace", () => {
    render(rail());
    expect(screen.queryByRole("button", { name: "Open notes and workspace" })).toBeNull();
  });
});

describe("on a desk", () => {
  it("draws no dock", () => {
    setPhone(false);
    render(rail());
    expect(screen.queryByTestId("phone-viewer-dock")).toBeNull();
    expect(document.documentElement.hasAttribute("data-phone-dock")).toBe(false);
  });
});

describe("the workspace rail's own opener", () => {
  function workspaceRail(phoneDockShown: boolean) {
    return (
      <GlobalWorkspaceRail
        open={false}
        activeTab="notes"
        onOpenChange={() => {}}
        onSelectTab={() => {}}
        phoneDockShown={phoneDockShown}
      >
        <p>Notes</p>
      </GlobalWorkspaceRail>
    );
  }

  it("steps aside while a dock shows, and stays where there is none", () => {
    setPhone(true);
    const { rerender } = render(workspaceRail(true));
    expect(screen.queryByTestId("phone-right-rail-toggle")).toBeNull();
    rerender(workspaceRail(false));
    expect(screen.getByTestId("phone-right-rail-toggle")).toBeTruthy();
  });

  it("the store knows while a dock is on screen", async () => {
    const { phoneDockShown } = await import("./phone-dock-store");
    const done = registerPhoneDock("w2");
    expect(phoneDockShown("w2")).toBe(true);
    done();
    done();
    expect(phoneDockShown("w2")).toBe(false);
  });
});

describe("the look (phone-viewer-dock.css, phone-sheet.css)", () => {
  const dockCss = readFileSync(join(__dirname, "phone-viewer-dock.css"), "utf8");
  const sheetCss = readFileSync(join(__dirname, "../phone-sheet/phone-sheet.css"), "utf8");
  // The rule written for that selector alone (not a list it shares).
  const rule = (css: string, selector: string) =>
    new RegExp(`(?:^|\\n\\s*\\n|\\}\\s*|\\*\\/\\s*)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("a drawer takes back the dock's height while you type, and its panel scrolls as one piece when it is short", () => {
    const typing = rule(sheetCss, 'html[data-phone-dock][data-keyboard-open="true"] .phone-sheet[data-detent="full"]');
    expect(typing).toMatch(/height: calc\(var\(--app-viewport-height, 100dvh\) - 8px/);
    expect(typing).not.toMatch(/phone-dock-bar/);
    const panels = readFileSync(join(__dirname, "survey-panels.css"), "utf8");
    const short = panels.slice(panels.indexOf("@media (max-height: 499px)"));
    for (const from of ["", 'html[data-keyboard-open="true"] ']) {
      expect(short).toContain(`${from}.mobile-pdf-sheet :is(.markups-panel, .mark-library, .search-drawer, .dh-panel--phone) {`);
      expect(short).toContain(`${from}.mobile-pdf-sheet :is(.markups-panel__list, .mark-library__body, .mobile-search-panel__results, .dh-body) {`);
    }
  });

  it("is Survey's 36px bar over the home bar's room, above every sheet", () => {
    expect(rule(dockCss, "html[data-phone-dock]")).toMatch(/--phone-dock-bar: calc\(36px \+ var\(--phone-dock-inset\)\)/);
    expect(rule(dockCss, "html[data-phone-dock]")).toMatch(/max\(10px, env\(safe-area-inset-bottom/);
    const dock = rule(dockCss, ".phone-viewer-dock");
    expect(dock).toMatch(/position: fixed;/);
    expect(dock).toMatch(/z-index: 96;/);
    expect(rule(sheetCss, ".phone-sheet")).toMatch(/z-index: 95;/);
  });

  it("draws Survey's pill: 30px tall, 124px at least, 12px words", () => {
    const pillRule = rule(dockCss, ".phone-viewer-dock__pill");
    expect(pillRule).toMatch(/height: 30px;/);
    expect(pillRule).toMatch(/min-width: 124px;/);
    expect(pillRule).toMatch(/font-size: 12px;/);
    expect(pillRule).toMatch(/border-radius: 15px;/);
  });

  it("stands every phone sheet and its dim on the dock, never under the keyboard", () => {
    expect(rule(sheetCss, "html[data-phone-dock] .phone-sheet-backdrop")).toMatch(/bottom: var\(--phone-dock-bar\);/);
    const sheet = rule(sheetCss, "html[data-phone-dock] .phone-sheet");
    expect(sheet).toMatch(/bottom: max\(\s*var\(--phone-dock-bar\),/);
    expect(sheet).toMatch(/--app-viewport-height/);
    expect(rule(sheetCss, 'html[data-phone-dock] .phone-sheet[data-detent="standard"]')).toMatch(/448px/);
  });

  it("pins every finger target to the painted bar, never onto the plan (Survey's dock pads)", () => {
    const root = rule(dockCss, "html[data-phone-dock]");
    expect(root).toMatch(/--phone-dock-reserve: env\(safe-area-inset-bottom, 0px\);/);
    expect(root).toMatch(/--phone-dock-drop: calc\(\(var\(--phone-dock-inset\) - var\(--phone-dock-reserve\)\) \/ 2\);/);
    expect(rule(dockCss, ".phone-viewer-dock")).toMatch(/padding: 0 [^;]* var\(--phone-dock-reserve, 0px\) /);
    const button = rule(dockCss, ".phone-viewer-dock__button");
    expect(button).toMatch(/height: 30px;/);
    expect(button).toMatch(/margin: 0 -7px;/);
    const pad = /\.phone-viewer-dock__button::after,\s*\.phone-viewer-dock__pill::after \{([^}]*)\}/.exec(dockCss)?.[1] ?? "";
    expect(pad).toMatch(/calc\(-3px - var\(--phone-dock-drop, 0px\)\)/);
    expect(pad).toMatch(/calc\(-3px - var\(--phone-dock-inset, 10px\) \+ var\(--phone-dock-drop, 0px\)\)/);

    // The same sums, worked: a 30px control (28px inside its border)
    // centred in the bar's band; its pad spans the bar, 1px in at each end.
    for (const { inset, reserve } of [{ inset: 10, reserve: 0 }, { inset: 34, reserve: 34 }]) {
      const bar = 36 + inset;
      const drop = (inset - reserve) / 2;
      const band = bar - reserve;
      const paddingTop = (band - 30) / 2 + 1;
      const padTop = paddingTop - (3 + drop);
      const padBottom = paddingTop + 28 + (3 + inset - drop);
      expect(padTop).toBe(1);
      expect(padBottom).toBe(bar - 1);
      expect(padBottom - padTop).toBeGreaterThanOrEqual(44);
    }
  });

  it("stops the viewer above the dock and keeps Reduce motion", () => {
    expect(rule(dockCss, "html[data-phone-dock] [data-phone-dock-room]")).toMatch(/padding-bottom: calc\(var\(--phone-dock-bar\) - var\(--app-safe-bottom, 0px\)\);/);
    expect(dockCss).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });
});
