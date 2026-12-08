// @vitest-environment jsdom
// Walkthru tester (sweep at 85fab7b, Dec 8): Escape on the Share dialog left
// focus on the page body. The dialog opens from a row of the Share or export
// menu, and that row goes with the menu, so the browser had nothing to give
// focus back to. The dialog now gives it to the menu's own button.
import { act, cleanup, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useNativeDialogPresence } from "./use-dialog-exit";

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  // jsdom's close gives focus back to nothing, like the browser after the opener left.
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    if (this.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function MenuOpener({ withFallback = true }: { withFallback?: boolean }) {
  const trigger = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [menu, setMenu] = useState(false);
  const [open, setOpen] = useState(false);
  useNativeDialogPresence(dialogRef, open, withFallback ? trigger : undefined);
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setMenu(true)}>
        Share or export
      </button>
      {menu ? (
        <div role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenu(false);
              setOpen(true);
            }}
          >
            Share walkthrough
          </button>
        </div>
      ) : null}
      <dialog ref={dialogRef}>
        <button type="button" onClick={() => setOpen(false)}>
          Close share dialog
        </button>
      </dialog>
    </>
  );
}

function openFromMenu() {
  render(<MenuOpener />);
  act(() => screen.getByRole("button", { name: "Share or export" }).click());
  const row = screen.getByRole("menuitem", { name: "Share walkthrough" });
  row.focus();
  act(() => row.click());
  const close = screen.getByRole("button", { name: "Close share dialog", hidden: true });
  close.focus();
  return close;
}

it("gives focus to the menu's button when the row that opened it is gone", () => {
  const close = openFromMenu();
  act(() => close.click());
  act(() => {
    vi.advanceTimersByTime(120);
  });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Share or export" }));
});

it("does the same at once under Reduce motion", () => {
  setReducedMotion(true);
  const close = openFromMenu();
  act(() => close.click());
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Share or export" }));
});

it("gives focus back to a plain opener that is still there", () => {
  function Plain() {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const [open, setOpen] = useState(false);
    useNativeDialogPresence(dialogRef, open);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Attach audio
        </button>
        <dialog ref={dialogRef}>
          <button type="button" onClick={() => setOpen(false)}>
            Done
          </button>
        </dialog>
      </>
    );
  }
  render(<Plain />);
  const opener = screen.getByRole("button", { name: "Attach audio" });
  opener.focus();
  act(() => opener.click());
  const done = screen.getByRole("button", { name: "Done", hidden: true });
  done.focus();
  act(() => done.click());
  act(() => {
    vi.advanceTimersByTime(120);
  });
  expect(document.activeElement).toBe(opener);
});

it("leaves focus alone when it has already gone somewhere real", () => {
  const close = openFromMenu();
  act(() => close.click());
  const elsewhere = document.createElement("button");
  document.body.appendChild(elsewhere);
  elsewhere.focus();
  act(() => {
    vi.advanceTimersByTime(120);
  });
  expect(document.activeElement).toBe(elsewhere);
  elsewhere.remove();
});

it("the viewer's Share dialog is given the Share or export button", async () => {
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const menu = readFileSync(path.resolve(__dirname, "viewer/viewer-share-menu.tsx"), "utf8");
  expect(menu).toMatch(/<ShareModal[\s\S]*?returnFocusRef=\{triggerRef\}/);
  const modal = readFileSync(path.resolve(__dirname, "viewer/share-modal.tsx"), "utf8");
  expect(modal).toContain("useNativeDialogPresence(dialogRef, open, returnFocusRef);");
});
