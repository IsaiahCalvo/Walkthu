// @vitest-environment jsdom
// Walkthru #967 (Codex WebKit pass, Dec 8): on /try, the Delete PDF box let
// Tab reach the page behind it. The app's confirm box now keeps Tab and
// Shift+Tab inside it and gives focus back to the button that opened it.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useConfirmDialog } from "./confirm-dialog";

afterEach(cleanup);

function Page() {
  const { confirm, dialog } = useConfirmDialog();
  return (
    <>
      <button type="button" onClick={() => void confirm({ title: "Delete \"plan.pdf\"?", confirmLabel: "Delete", danger: true })}>
        Delete row
      </button>
      <button type="button">Page control</button>
      {dialog}
    </>
  );
}

function open() {
  render(<Page />);
  const opener = screen.getByRole("button", { name: "Delete row" });
  opener.focus();
  act(() => fireEvent.click(opener));
  return opener;
}

it("starts on the answer and wraps Tab both ways inside the box", () => {
  open();
  const close = screen.getByRole("button", { name: "Close" });
  const del = screen.getByRole("button", { name: "Delete" });
  expect(document.activeElement).toBe(del);
  fireEvent.keyDown(del, { key: "Tab" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(del);
});

it("leaves a Tab in the middle to the browser", () => {
  open();
  const cancel = screen.getByRole("button", { name: "Cancel" });
  cancel.focus();
  const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
  cancel.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
});

it("gives focus back to the button that opened it on Cancel and on Escape", () => {
  const opener = open();
  act(() => fireEvent.click(screen.getByRole("button", { name: "Cancel" })));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(opener);

  act(() => fireEvent.click(opener));
  fireEvent.keyDown(screen.getByRole("button", { name: "Delete" }), { key: "Escape" });
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

it("keeps the press on the dark ground from also moving focus, so it goes back to the opener", () => {
  const opener = open();
  const scrim = screen.getByRole("alertdialog").parentElement!;
  const press = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
  act(() => {
    scrim.dispatchEvent(press);
  });
  expect(press.defaultPrevented).toBe(true);
  act(() => fireEvent.click(scrim));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

// Tester on 968, phone 390: a tap on the ground over the "Walkthru home"
// link closed the box on the press, and the tap's click then opened Home.
it("closes on the click, not the press, so a tap's click lands on the ground", () => {
  open();
  const scrim = screen.getByRole("alertdialog").parentElement!;
  act(() => {
    scrim.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  });
  expect(screen.getByRole("alertdialog")).toBeTruthy();
  act(() => fireEvent.click(scrim));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("stays open when a press starts in the box and lets go on the ground", () => {
  open();
  const box = screen.getByRole("alertdialog");
  act(() => {
    screen.getByRole("heading").dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  });
  act(() => fireEvent.click(box.parentElement!));
  expect(screen.getByRole("alertdialog")).toBe(box);
});

// Tester on 968: a press on the title sent focus to the page while the box
// stayed open, and Escape no longer closed it.
it("takes focus itself on a press on its words, so Escape still closes it", () => {
  const opener = open();
  const box = screen.getByRole("alertdialog");
  expect(box.tabIndex).toBe(-1);
  box.focus();
  fireEvent.keyDown(box, { key: "Escape" });
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(document.activeElement).toBe(opener);
});

// Tester on 968: a press that starts on the ground and lets go in the box
// closed it, since the browser aims that click at the ground.
it("stays open when a press starts on the ground and lets go in the box", () => {
  open();
  const box = screen.getByRole("alertdialog");
  const scrim = box.parentElement!;
  act(() => {
    scrim.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
    screen.getByRole("heading").dispatchEvent(new MouseEvent("pointerup", { bubbles: true, cancelable: true }));
  });
  act(() => fireEvent.click(scrim));
  expect(screen.getByRole("alertdialog")).toBe(box);
});
