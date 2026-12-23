// @vitest-environment jsdom
// Walkthru tester follow-up on PR 979 (Dec 8): Escape on a page's options
// menu left focus on the body, not on its button.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import type { SheetEntry } from "./floor-rail-model";

vi.mock("@/app/actions/drawing-revision-actions", () => ({
  listDrawingVersionsAction: vi.fn(),
  openDrawingVersionAction: vi.fn(),
}));
vi.mock("@/lib/drawing-revision-upload", () => ({ uploadDrawingRevision: vi.fn() }));
vi.mock("@/lib/upload-flow", () => ({ uploadFloorPlanToWalkthrough: vi.fn() }));

afterEach(() => {
  cleanup();
});

// The phone sheets' own focus rules (first button on open, focus back on
// close) live in the shared PhoneSheet now (phone-sheet tests); KAL-952 put
// the last side-panel sheet, the workspace, on it too.

function sheet(key: string, sheetNumber: number): SheetEntry {
  return {
    key,
    floorId: "f",
    pageIndex: sheetNumber - 1,
    sheetNumber,
    title: `Sheet ${sheetNumber}`,
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: "https://example.com/sheet.pdf",
  };
}

it.each([
  ["", false],
  [" under React's development double run", true],
])("Escape on a page's options menu gives focus back to its button%s", (_, strict) => {
  const panel = (
    <SheetsPanel
      entries={[sheet("f:0", 1), sheet("f:1", 2)]}
      activePageKey={null}
      thumbnails={{}}
      onThumbnailVisible={vi.fn()}
      onJump={vi.fn()}
      pageActions={{ onMovePage: vi.fn(), onDeletePages: vi.fn() }}
    />
  );
  render(strict ? <StrictMode>{panel}</StrictMode> : panel);
  const options = screen.getByRole("button", { name: "Page 2 actions" });
  options.focus();
  fireEvent.click(options);
  expect(screen.getByRole("menu")).not.toBeNull();
  expect(document.activeElement?.closest('[role="menu"]')).not.toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Page 2 actions" }));
});
