// @vitest-environment jsdom
// KAL-946: the phone hub (Pages, Search, Bookmarks) is a PhoneSheet that
// stays in the page while shut, under its own tab row instead of a title
// and a cross, as Survey's hub sheet (PDFSidebar.jsx).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { PhoneSheet } from "./phone-sheet";

const css = readFileSync(join(__dirname, "phone-sheet.css"), "utf8");

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  resetBackLayersForTests();
});

const mounts = { count: 0, unmounts: 0 };
function Listener() {
  useEffect(() => {
    mounts.count += 1;
    return () => {
      mounts.unmounts += 1;
    };
  }, []);
  return <p>Panel body</p>;
}

function Hub({ startOpen = false }: { startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Pages</button>
      <PhoneSheet
        open={open}
        onClose={() => setOpen(false)}
        label="Pages"
        testId="hub"
        keepMounted
        expandable
        flush
        head={<div role="group" aria-label="Document panels"><button type="button">Search</button></div>}
      >
        <Listener />
      </PhoneSheet>
    </>
  );
}

const sheet = () => screen.getByTestId("hub");

it("stays in the page while shut: hidden, inert, no dialog, no dim, its panels still mounted", async () => {
  mounts.count = 0;
  mounts.unmounts = 0;
  render(<Hub />);
  expect(sheet().hidden).toBe(true);
  expect(sheet().hasAttribute("inert")).toBe(true);
  expect(sheet().getAttribute("role")).toBeNull();
  expect(sheet().hasAttribute("data-viewer-occluder")).toBe(false);
  expect(screen.queryByTestId("hub-backdrop")).toBeNull();
  // Nothing on the page finds a modal dialog while it is shut.
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(mounts.count).toBe(1);
  // Nor does Survey's pinned bar step aside for it (PinnedToolsDock.css).
  expect(document.querySelector(".mobile-pdf-sheet:not(.is-collapsed)")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Pages" }));
  await act(async () => {});
  expect(document.querySelector(".mobile-pdf-sheet:not(.is-collapsed)")).toBe(sheet());
});

it("rises as the modal dialog, then slides out and stays mounted, ready to rise again from the bottom", async () => {
  vi.useFakeTimers();
  mounts.count = 0;
  mounts.unmounts = 0;
  render(<Hub />);
  fireEvent.click(screen.getByRole("button", { name: "Pages" }));
  await act(async () => {});
  expect(sheet().hidden).toBe(false);
  expect(screen.getByRole("dialog", { name: "Pages" }).getAttribute("aria-modal")).toBe("true");
  expect(sheet().dataset.detent).toBe("standard");
  expect(sheet().hasAttribute("data-flush")).toBe(true);
  // A tap outside closes it (Survey: a tap outside, a swipe down, Back).
  fireEvent.click(screen.getByTestId("hub-backdrop"));
  await act(async () => {});
  expect(sheet().dataset.phase).toBe("closing");
  await act(async () => {
    vi.advanceTimersByTime(400);
  });
  expect(sheet().dataset.phase).toBe("closed");
  expect(sheet().hidden).toBe(true);
  // The slide's leftovers are gone, so the next open starts at the bottom edge.
  expect(sheet().style.transform).toBe("");
  expect(mounts.unmounts).toBe(0);
  expect(screen.getByText("Panel body")).toBeTruthy();
});

it("shows its own row in place of the title and the cross", async () => {
  render(<Hub startOpen />);
  await act(async () => {});
  expect(screen.getByRole("group", { name: "Document panels" })).toBeTruthy();
  expect(screen.queryByRole("heading")).toBeNull();
  expect(screen.queryByRole("button", { name: /close/i })).toBeNull();
  expect(sheet().querySelector(".phone-sheet__head--own")).toBeTruthy();
});

it("closes on Escape like every phone sheet", async () => {
  render(<Hub startOpen />);
  await act(async () => {});
  fireEvent.keyDown(screen.getByRole("button", { name: "Search" }), { key: "Escape" });
  await act(async () => {});
  expect(sheet().dataset.phase).toBe("closing");
});

it("the stylesheet hides a shut sheet and gives a flush body to the panels", () => {
  expect(css).toMatch(/\.phone-sheet\[hidden\] \{\s*display: none;/);
  expect(css).toMatch(/\.phone-sheet\[data-flush\] \.phone-sheet__body \{[^}]*padding: 0;[^}]*\}/);
});

it("opens on a panel with no button of its own (History): focus still comes in, past the hidden panels' buttons", async () => {
  // jsdom has no checkVisibility; the browser's says no for a panel put away.
  const proto = HTMLElement.prototype as { checkVisibility?: () => boolean };
  proto.checkVisibility = function (this: HTMLElement) {
    return !this.closest('[style*="display: none"]');
  };
  render(
    <PhoneSheet open onClose={() => {}} label="History" testId="hub" keepMounted head={<></>}>
      <div style={{ display: "none" }}><button type="button">A hidden panel&apos;s</button></div>
      <p>History starts once this file is in an account.</p>
    </PhoneSheet>,
  );
  await act(() => new Promise((done) => setTimeout(done, 20)));
  delete proto.checkVisibility;
  expect(document.activeElement).toBe(sheet());
});
