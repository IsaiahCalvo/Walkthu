// @vitest-environment jsdom
// Tester on 968: a press that started on the confirm box's dark ground and
// let go inside the box closed it, since the browser aims that click at the
// ground. The box now stays open; a full press and release on the ground
// still closes it.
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
      {dialog}
    </>
  );
}

function open() {
  render(<Page />);
  act(() => fireEvent.click(screen.getByRole("button", { name: "Delete row" })));
  return screen.getByRole("alertdialog");
}

const press = (target: Element, type: string) =>
  target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true }));

it("stays open when a press starts on the ground and lets go in the box", () => {
  const box = open();
  const scrim = box.parentElement!;
  act(() => {
    press(scrim, "pointerdown");
    press(screen.getByRole("heading"), "pointerup");
  });
  act(() => fireEvent.click(scrim));
  expect(screen.getByRole("alertdialog")).toBe(box);
});

it("still closes on a press and release on the ground", () => {
  const box = open();
  const scrim = box.parentElement!;
  act(() => {
    press(scrim, "pointerdown");
    press(scrim, "pointerup");
  });
  act(() => fireEvent.click(scrim));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});
