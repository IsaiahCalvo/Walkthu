// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

// Walkthru #564: Cancel closed the dialog while "Saving…", but the PDF still
// uploaded and a saved note showed. Closing the dialog stops the save.

let finishSave: (value: unknown) => void = () => {};
const saveToOneDrive = vi.fn(() => new Promise((resolve) => (finishSave = resolve)));
const signals: AbortSignal[] = [];
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
  browseDrive: async () => ({ folders: [], places: [], files: [] }),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...(args as [])),
  stopSaveWith: (_bytes: Uint8Array, signal: AbortSignal) => signals.push(signal),
}));

import { OneDriveSaveDialog } from "./onedrive-save-dialog";

afterEach(() => {
  cleanup();
  signals.length = 0;
  window.localStorage.clear();
});

it("Cancel while saving stops the save and reports nothing", async () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const { rerender } = render(
    <OneDriveSaveDialog heading="Save PDF to OneDrive" defaultName="Plan.pdf" bytes={new Uint8Array([1])} onSaved={onSaved} onClose={onClose} />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Save here" }));
  await vi.waitFor(() => expect(saveToOneDrive).toHaveBeenCalled());
  expect(signals).toHaveLength(1);
  expect(signals[0].aborted).toBe(false);

  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalled();
  // The parent takes the dialog away on close.
  rerender(<></>);
  expect(signals[0].aborted).toBe(true);

  finishSave({ name: "Plan.pdf", webUrl: null });
  await Promise.resolve();
  expect(onSaved).not.toHaveBeenCalled();
});
