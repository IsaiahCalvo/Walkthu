// @vitest-environment jsdom

import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { NodeRecord } from "@/lib/walkthroughs";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { FloorRail } from "./floor-rail";
import { NodeSearchProvider, usePublishSearchNodes } from "./floor-rail-node-search";
import { marksHidden, setMarksHidden } from "./marks-hidden";
import { pinJumpCenter } from "./pin-layer/pin-coords";
import { rememberSavedLocation } from "./pin-layer/node-location-overrides";
import { ViewerModeProvider } from "./viewer-mode";

vi.mock("./floor-rail-sheets-panel", () => ({ SheetsPanel: () => null }));
vi.mock("./floor-rail-search-panel", () => ({ SearchPanel: () => <input aria-label="PDF search" /> }));
vi.mock("./floor-rail-bookmarks-panel", () => ({ BookmarksPanel: () => null }));
vi.mock("./floor-rail-markups-panel", () => ({ MarkupsPanel: () => null }));
vi.mock("./floor-rail-comments-panel", () => ({ CommentsPanel: () => null }));
vi.mock("./floor-rail-layers-panel", () => ({ LayersPanel: () => null }));
vi.mock("./use-floor-rail-thumbnails", () => ({
  useFloorRailThumbnails: () => ({ caches: {}, thumbnails: {}, handleThumbnailVisible: vi.fn() }),
}));

const base = {
  id: "1", title: "A10", nodeTypeId: "camera", location: "Hall", floor_id: "f",
  xPct: 0.1, yPct: 0.2, pageIndex: 0, updated_at: "",
};
const nodes = [
  base,
  { ...base, id: "2", title: "A2", location: "Gym" },
  { ...base, id: "3", title: "B4", location: "North lobby", nodeTypeId: null, pageIndex: 1 },
  { ...base, id: "ghost", title: "Deleted page", pageIndex: 8 },
];
const moved = new Map([["3", { xPct: 0.4, yPct: 0.8 }]]);
function Publish({ live }: { live: NodeRecord[] }) {
  usePublishSearchNodes(live, moved);
  return null;
}

function rail(live: NodeRecord[], onJump = vi.fn(), readonly = false) {
  return (
    <ViewerModeProvider value={{ mode: readonly ? "readonly" : "edit" }}>
      <NodeSearchProvider>
        <Publish live={live} />
        <FloorRail
          walkthroughId="walk"
          floors={[{
            id: "f", level_index: 0, name: "Floor", active_asset_id: "a",
            floor_assets: [{
              id: "a", kind: "floor_plan", format: "pdf", storage_path: "plan.pdf",
              original_filename: "plan.pdf", width: 800, height: 400,
            }],
          }]}
          nodes={nodes}
          nodeTypes={[{ id: "camera", name: "Camera" }]}
          pdfPageCounts={{ f: 2 }}
          activePageKey="f:0"
          searchResults={[]}
          activeSearchResultId={null}
          onSearchResultsChange={vi.fn()}
          onActiveSearchResultChange={vi.fn()}
          onJump={vi.fn()}
          onJumpToSearchResult={vi.fn()}
          onJumpToNode={onJump}
        />
      </NodeSearchProvider>
    </ViewerModeProvider>
  );
}

function openNodes() {
  fireEvent.click(screen.getByRole("button", { name: /^Search( text)?$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Nodes" }));
}

const lookup = (value: string) => fireEvent.change(screen.getByLabelText("Search nodes"), { target: { value } });
const names = () => within(screen.getByRole("list", { name: "Matching nodes" }))
  .queryAllByRole("button").map((row) => row.querySelector("span")?.firstChild?.textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("looks up tag, category and location separately or together, keeping the PDF text query", () => {
  render(rail(nodes));
  fireEvent.click(screen.getByRole("button", { name: /^Search( text)?$/ }));
  fireEvent.change(screen.getByLabelText("PDF search"), { target: { value: "desk" } });
  fireEvent.click(screen.getByRole("button", { name: "Nodes" }));
  expect(names()).toEqual(["A2", "A10", "B4"]);
  lookup("a10");
  expect(names()).toEqual(["A10"]);
  lookup("camera");
  expect(names()).toEqual(["A2", "A10"]);
  lookup("LOBBY");
  expect(names()).toEqual(["B4"]);
  lookup("gym camera");
  expect(names()).toEqual(["A2"]);
  fireEvent.click(screen.getByRole("button", { name: "PDF text" }));
  expect((screen.getByLabelText("PDF search") as HTMLInputElement).value).toBe("desk");
});

it("counts matching categories and drops unavailable page, deleted and recategorized nodes", () => {
  const { rerender } = render(rail(nodes));
  openNodes();
  const category = screen.getByLabelText("Filter nodes by category");
  const choices = () => {
    fireEvent.click(category);
    const words = screen.getAllByRole("option").map((row) => row.textContent);
    fireEvent.click(category);
    return words;
  };
  expect(choices()).toEqual(["All categories (3)", "Camera (2)", "No category (1)"]);
  fireEvent.click(category);
  fireEvent.click(screen.getByRole("option", { name: "Camera (2)" }));
  expect(names()).toEqual(["A2", "A10"]);
  lookup("Gym");
  expect(category.textContent).toContain("Camera (1)");
  expect(names()).toEqual(["A2"]);
  lookup("");
  rerender(rail([{ ...base, title: "Renamed", nodeTypeId: null }]));
  expect(category.textContent).toBe("All categories (1)");
  expect(choices()).toEqual(["All categories (1)", "No category (1)"]);
  expect(names()).toEqual(["Renamed"]);
});

it("picks a moved node on another sheet and closes the phone's hub sheet, as Survey's Search does", async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === PHONE_LAYOUT_MEDIA }));
  const jump = vi.fn();
  render(rail(nodes, jump));
  // The dock's pill opens the hub (KAL-948); Search is a tab in it.
  fireEvent.click(screen.getByTestId("phone-dock-hub"));
  // The sheet rises on its next frame.
  await act(async () => {});
  fireEvent.click(within(screen.getByTestId("floor-rail-sheet")).getByRole("button", { name: /^Search( text)?$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Nodes" }));
  expect(screen.getByTestId("floor-rail").dataset.open).toBe("true");
  expect(screen.getByTestId("floor-rail-sheet").hidden).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /B4 Page 2/ }));
  expect(jump).toHaveBeenCalledWith(expect.objectContaining({ id: "3", floor_id: "f", pageIndex: 1, xPct: 0.4, yPct: 0.8 }));
  expect(screen.getByTestId("floor-rail").dataset.open).toBe("false");
});

it("searches saved location edits in this walk without exposing local overrides to a shared view", () => {
  const { rerender } = render(rail(nodes));
  openNodes();
  lookup("Reception");
  expect(names()).toEqual([]);
  act(() => {
    rememberSavedLocation("walk", "1", "Hall", "Reception");
    dispatchWalkthroughEvent("walkthrough.node.updated", {
      walkthroughId: "walk", nodeId: "1", fields: { location: "Reception" },
    });
  });
  expect(names()).toEqual(["A10"]);
  rerender(rail(nodes, vi.fn(), true));
  expect(names()).toEqual([]);
  lookup("Hall");
  expect(names()).toEqual(["A10"]);
});

it("keeps every result reachable on large plans without mounting all rows at once", () => {
  const many = Array.from({ length: 105 }, (_, index) => ({ ...base, title: "Tag " + index, id: "n" + index }));
  render(rail(many));
  openNodes();
  expect(names()).toHaveLength(100);
  fireEvent.click(screen.getByRole("button", { name: "Show more nodes (5 left)" }));
  expect(names()).toHaveLength(105);
  lookup("Tag 104");
  expect(names()).toEqual(["Tag 104"]);
});

it.each([
  [0, 0, 200, 300],
  [0, 90, 300, 0],
  [0, 180, 600, 100],
  [0, 270, 500, 400],
  [90, 90, 500, 0],
  [270, 180, 200, 100],
])("centers the pin at PDF turn %i and view turn %i", (pdf, view, centerX, centerY) => {
  const page = document.createElement("div");
  page.dataset.pageRotation = String(pdf);
  page.dataset.viewRotation = String(view);
  Object.defineProperties(page, { offsetWidth: { value: 800 }, offsetHeight: { value: 400 } });
  expect(pinJumpCenter(page, { xPct: 0.25, yPct: 0.75 })).toEqual({ centerX, centerY });
});

it("shows hidden Nodes again when one is picked from the list (#851)", () => {
  render(rail(nodes));
  openNodes();
  act(() => setMarksHidden(true));
  fireEvent.click(screen.getByRole("button", { name: /^A2 Page 1/ }));
  expect(marksHidden()).toBe(false);
});

it.each([
  ["someone invited to view", { invite: true }, 1],
  ["a public link", {}, 0],
])("Comments tab for %s (KAL-1018)", (_who, why, count) => {
  render(<ViewerModeProvider value={{ mode: "readonly", ...why }}>{rail(nodes).props.children}</ViewerModeProvider>);
  expect(screen.queryAllByRole("button", { name: "Comments" })).toHaveLength(count);
});
