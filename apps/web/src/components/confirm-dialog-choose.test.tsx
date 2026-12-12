// @vitest-environment jsdom
// KAL-933: the confirm box can offer a third answer, for Save / Discard /
// Cancel before unsaved edits are left behind.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useConfirmDialog, type ConfirmChoice } from "./confirm-dialog";

afterEach(cleanup);

let answer: ConfirmChoice | boolean | null = null;

function Page() {
  const { choose, confirm, dialog } = useConfirmDialog();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          void choose({ title: "Save changes?", confirmLabel: "Save", secondaryLabel: "Discard" }).then((value) => {
            answer = value;
          })
        }
      >
        Leave
      </button>
      <button
        type="button"
        onClick={() =>
          void confirm({ title: "Delete it?", confirmLabel: "Delete", secondaryLabel: "Ignored" }).then((value) => {
            answer = value;
          })
        }
      >
        Delete
      </button>
      {dialog}
    </>
  );
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

it("resolves each of its three answers", async () => {
  render(<Page />);
  for (const [button, expected] of [
    ["Save", "confirm"],
    ["Discard", "secondary"],
    ["Cancel", "cancel"],
  ] as const) {
    answer = null;
    act(() => fireEvent.click(screen.getByRole("button", { name: "Leave" })));
    const dialog = screen.getByRole("alertdialog", { name: "Save changes?" });
    // The main answer has focus, as in every confirm box.
    expect(document.activeElement?.textContent).toBe("Save");
    act(() => fireEvent.click(screen.getAllByRole("button", { name: button }).find((el) => dialog.contains(el))!));
    await settle();
    expect(answer).toBe(expected);
  }
});

it("keeps confirm() a plain yes or no, with no third button", async () => {
  render(<Page />);
  answer = null;
  act(() => fireEvent.click(screen.getByRole("button", { name: "Delete" })));
  expect(screen.queryByRole("button", { name: "Ignored" })).toBeNull();
  act(() => fireEvent.click(screen.getAllByRole("button", { name: "Delete" })[1]!));
  await settle();
  expect(answer).toBe(true);
});
