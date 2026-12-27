// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const showToast = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => true }));
vi.mock("./use-walk-files", () => ({
  useWalkFiles: () => ({
    formats: [{ value: "pdf", label: "PDF" }],
    make: async () => ({ name: "Plan-annotated.pdf", bytes: new Uint8Array(1), contentType: "application/pdf" }),
  }),
}));
vi.mock("@/lib/google-drive", async (actual) => ({ ...(await actual<object>()), saveToGoogleDrive: save }));
vi.mock("@/lib/microsoft-drive", async (actual) => ({
  ...(await actual<object>()),
  driveConnectionStatus: async () => ({ connected: true }),
}));

import { SaveToGoogleDriveItem } from "./save-to-google-drive-item";

const props = { walkthroughId: "w1", floors: [], activeFloorId: null, title: "Plan" };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const press = async () => {
  await Promise.resolve();
  fireEvent.click(screen.getByRole("menuitem", { name: "Save to Google Drive…" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(save).toHaveBeenCalled());
};

it("says where the file went, with a button that opens it, and closes the menu", async () => {
  save.mockResolvedValue({ name: "Plan-annotated 1.pdf", webViewLink: "https://drive.google.com/f" });
  const onDone = vi.fn();
  render(<SaveToGoogleDriveItem {...props} onDone={onDone} />);
  await press();
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(
    "Saved Plan-annotated 1.pdf to Google Drive, in the Walkthru folder.", "success",
    { action: { label: "Open in Google Drive", onClick: expect.any(Function) } },
  ));
  expect(onDone).toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("Cancel stops a save under way and says nothing more", async () => {
  let signal: AbortSignal | undefined;
  save.mockImplementation((_client: unknown, file: { signal: AbortSignal }) => {
    signal = file.signal;
    return new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(new Error("stopped"))));
  });
  render(<SaveToGoogleDriveItem {...props} />);
  await press();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(signal?.aborted).toBe(true);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(showToast).not.toHaveBeenCalled();
  // The window opens ready to save again.
  fireEvent.click(screen.getByRole("menuitem", { name: "Save to Google Drive…" }));
  expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false);
});
