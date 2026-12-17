// @vitest-environment jsdom
// Walkthru tester (sweep at 85fab7b, Dec 8): on a phone, Escape didn't close
// the Pages or Notes sheet; only their Close buttons did. Escape now closes
// the open sheet on a phone, unless a field, menu or dialog already used it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findReopenButton, usePhoneSheetEscape } from "./use-phone-sheet-escape";
import { phoneDockSelector } from "./phone-dock-store";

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

function Sheet({ extra }: { extra?: ReactNode }) {
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLElement | null>(null);
  usePhoneSheetEscape({ open, sheetRef: ref, onClose: () => setOpen(false), reopenTestId: "reopen" });
  return (
    <>
      {open ? null : (
        <button type="button" data-testid="reopen" onClick={() => setOpen(true)}>
          Open pages and panels
        </button>
      )}
      <aside ref={ref} data-testid="sheet" data-open={open}>
        <button type="button">Page 1</button>
        <input aria-label="Search" />
      </aside>
      <button type="button">Elsewhere</button>
      {extra}
    </>
  );
}

const sheetOpen = () => screen.getByTestId("sheet").getAttribute("data-open");

it("Escape in the sheet closes it and hands focus to the reopen button", () => {
  render(<Sheet />);
  const row = screen.getByRole("button", { name: "Page 1" });
  row.focus();
  fireEvent.keyDown(row, { key: "Escape" });
  expect(sheetOpen()).toBe("false");
  act(() => {
    vi.advanceTimersByTime(0);
  });
  expect(document.activeElement).toBe(screen.getByTestId("reopen"));
});

it("Escape with focus nowhere closes it too", () => {
  render(<Sheet />);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(sheetOpen()).toBe("false");
});

it("leaves an Escape that a field already used", () => {
  render(<Sheet />);
  const field = screen.getByRole("textbox", { name: "Search" });
  field.addEventListener("keydown", (event) => event.preventDefault());
  fireEvent.keyDown(field, { key: "Escape" });
  expect(sheetOpen()).toBe("true");
});

it("leaves Escape to an open menu or dialog", () => {
  render(<Sheet extra={<div role="menu" />} />);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(sheetOpen()).toBe("true");
});

it("leaves Escape aimed at another part of the page", () => {
  render(<Sheet />);
  const other = screen.getByRole("button", { name: "Elsewhere" });
  fireEvent.keyDown(other, { key: "Escape" });
  expect(sheetOpen()).toBe("true");
});

it("does nothing above a phone, where the panel sits beside the drawing", () => {
  setPhone(false);
  render(<Sheet />);
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(sheetOpen()).toBe("true");
});

it("the right rail's phone sheet uses it; the left rail's panels are the shared PhoneSheet, which has its own Escape", async () => {
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const left = readFileSync(path.resolve(__dirname, "floor-rail.tsx"), "utf8");
  const right = readFileSync(path.resolve(__dirname, "pin-layer/global-workspace-rail.tsx"), "utf8");
  // KAL-946: on a phone Pages, Search and Bookmarks rise in Survey's hub
  // sheet; PhoneSheet closes on Escape and hands focus back to the strip
  // tab that opened it.
  expect(left).not.toContain("usePhoneSheetEscape");
  expect(left).toMatch(/<PhoneSheet[\s\S]*?keepMounted/);
  expect(right).toMatch(/usePhoneSheetEscape\(\{[\s\S]*?reopenTestId: "phone-right-rail-toggle"/);
});

// KAL-948 review: the workspace's opener is on this walk's dock (on the
// page's body); a walk kept open in the background has its own hidden one
// earlier in the page, which must never take focus.
it("hands focus to this walk's own opener, never another walk's", () => {
  function Scoped() {
    const [open, setOpen] = useState(true);
    const ref = useRef<HTMLElement | null>(null);
    usePhoneSheetEscape({
      open,
      sheetRef: ref,
      onClose: () => setOpen(false),
      reopenTestId: "reopen",
      reopenWithin: phoneDockSelector("walk-a"),
    });
    return (
      <>
        <div data-viewer-scope="">
          <button type="button" data-testid="reopen" hidden>Background walk</button>
        </div>
        <div data-viewer-scope="">
          <aside ref={ref} data-testid="sheet">
            <button type="button">Notes</button>
          </aside>
        </div>
        <nav data-testid="phone-viewer-dock" data-walkthrough-id="walk-a">
          <button type="button" data-testid="reopen">This walk</button>
        </nav>
      </>
    );
  }
  render(<Scoped />);
  const row = screen.getByRole("button", { name: "Notes" });
  row.focus();
  fireEvent.keyDown(row, { key: "Escape" });
  act(() => {
    vi.advanceTimersByTime(0);
  });
  expect(document.activeElement?.textContent).toBe("This walk");
});

it("finds the opener in the sheet's own viewer before the rest of the page", () => {
  document.body.innerHTML = `
    <div data-viewer-scope=""><button data-testid="reopen">Other</button></div>
    <div data-viewer-scope=""><aside id="s"></aside><button data-testid="reopen">Mine</button></div>`;
  const sheet = document.getElementById("s");
  expect(findReopenButton("reopen", sheet)?.textContent).toBe("Mine");
  expect(findReopenButton("reopen", sheet, '[data-x="none"]')?.textContent).toBe("Mine");
  expect(findReopenButton("reopen", null)?.textContent).toBe("Other");
  expect(phoneDockSelector('a"b')).toBe('[data-testid="phone-viewer-dock"][data-walkthrough-id="a\\"b"]');
  document.body.innerHTML = "";
});
