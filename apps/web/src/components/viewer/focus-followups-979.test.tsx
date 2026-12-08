// @vitest-environment jsdom
// Walkthru tester follow-ups on PR 979 (Dec 8): a phone sheet opened with
// Enter left focus on the page body (its opener goes away with the open), and
// Escape on a page's options menu left focus on the body, not on its button.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SheetsPanel } from "./floor-rail-sheets-panel";
import type { SheetEntry } from "./floor-rail-model";
import { usePhoneSheetEscape } from "./use-phone-sheet-escape";

vi.mock("@/app/actions/drawing-revision-actions", () => ({
  listDrawingVersionsAction: vi.fn(),
  openDrawingVersionAction: vi.fn(),
}));
vi.mock("@/lib/drawing-revision-upload", () => ({ uploadDrawingRevision: vi.fn() }));
vi.mock("@/lib/upload-flow", () => ({ uploadFloorPlanToWalkthrough: vi.fn() }));

function setPhone(phone: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: phone,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  setPhone(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Sheet({ startOpen = false }: { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const ref = useRef<HTMLElement | null>(null);
  usePhoneSheetEscape({ open, sheetRef: ref, onClose: () => setOpen(false), reopenTestId: "reopen" });
  return (
    <>
      {open ? null : (
        <button type="button" data-testid="reopen" onClick={() => setOpen(true)}>
          Open pages and panels
        </button>
      )}
      <aside ref={ref} data-open={open}>
        <input aria-label="Search" />
        <button type="button">Page 1</button>
      </aside>
      <button type="button">Elsewhere</button>
    </>
  );
}

function openFromKeyboard() {
  const opener = screen.getByTestId("reopen");
  opener.focus();
  act(() => opener.click());
  // The opener unmounted with the open, so focus fell to the body.
  expect(document.activeElement).toBe(document.body);
  act(() => {
    vi.advanceTimersByTime(0);
  });
}

// As in floor-rail.tsx: the opener fades out (useExitPresence) and goes away
// after the open, so it is still on the page when the sheet opens.
function FadingOpenerSheet() {
  const [open, setOpen] = useState(false);
  const [openerShown, setOpenerShown] = useState(true);
  const ref = useRef<HTMLElement | null>(null);
  usePhoneSheetEscape({ open, sheetRef: ref, onClose: () => setOpen(false), reopenTestId: "reopen" });
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => setOpenerShown(false), 200);
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <>
      {openerShown ? (
        <button type="button" data-testid="reopen" onClick={() => setOpen(true)}>
          Open pages and panels
        </button>
      ) : null}
      <aside ref={ref} data-open={open}>
        <input aria-label="Search" />
        <button type="button">Page 1</button>
      </aside>
    </>
  );
}

it("takes focus from an opener that is still fading out", () => {
  render(<FadingOpenerSheet />);
  const opener = screen.getByTestId("reopen");
  opener.focus();
  act(() => opener.click());
  act(() => {
    vi.advanceTimersByTime(0);
  });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Page 1" }));
  act(() => {
    vi.advanceTimersByTime(200);
  });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Page 1" }));
});

it("a phone sheet that opens with focus nowhere puts it on its first button, not a field", () => {
  render(<Sheet />);
  openFromKeyboard();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Page 1" }));
});

it("leaves focus that already went somewhere real", () => {
  render(<Sheet />);
  const opener = screen.getByTestId("reopen");
  act(() => opener.click());
  screen.getByRole("button", { name: "Elsewhere" }).focus();
  act(() => {
    vi.advanceTimersByTime(0);
  });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Elsewhere" }));
});

it("does not take focus for a sheet that was already open when the page loaded", () => {
  render(<Sheet startOpen />);
  act(() => {
    vi.advanceTimersByTime(0);
  });
  expect(document.activeElement).toBe(document.body);
});

it("does nothing above a phone", () => {
  setPhone(false);
  render(<Sheet />);
  openFromKeyboard();
  expect(document.activeElement).toBe(document.body);
});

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
  vi.useRealTimers();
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
  const options = screen.getByRole("button", { name: "Page 2 options" });
  options.focus();
  fireEvent.click(options);
  expect(screen.getByRole("menu")).not.toBeNull();
  expect(document.activeElement?.closest('[role="menu"]')).not.toBeNull();
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Page 2 options" }));
});
