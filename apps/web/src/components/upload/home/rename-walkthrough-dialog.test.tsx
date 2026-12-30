// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RenameWalkthroughDialog } from "./rename-walkthrough-dialog";

afterEach(cleanup);

it("leaves Saving… and shows an error when the save throws (#1029)", async () => {
  const onClose = vi.fn();
  render(
    <RenameWalkthroughDialog
      initialName="Old"
      onSave={() => Promise.reject(new TypeError("Failed to fetch"))}
      onClose={onClose}
    />,
  );
  fireEvent.change(screen.getByLabelText("Document name"), { target: { value: "New" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
  });

  expect(screen.getByRole("alert").textContent).toBe("Couldn’t save the name. We can’t reach the server. Check your connection and try again.");
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});
