// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const save = vi.hoisted(() => vi.fn());
const connectDrive = vi.hoisted(() => vi.fn());
const openTab = vi.hoisted(() => vi.fn());
let connected = true;
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/sign-in-tab", () => ({ openSignInTab: openTab }));
vi.mock("@/lib/google-drive", async (actual) => ({ ...(await actual<object>()), saveToGoogleDrive: save }));
vi.mock("@/lib/microsoft-drive", async (actual) => ({
  ...(await actual<object>()),
  connectDrive,
  driveConnectionStatus: async () => ({ connected }),
}));

import { GoogleDriveSaveError } from "@/lib/google-drive";
import { GoogleSaveDialog } from "./google-save-dialog";

const file = { bytes: new Uint8Array(1), contentType: "application/pdf" };
function show() {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const view = render(
    <GoogleSaveDialog formats={[{ value: "pdf", label: "PDF", name: "Plan.pdf" }]} makeFile={async () => file} onSaved={onSaved} onClose={onClose} />,
  );
  return { onSaved, onClose, ...view };
}
const press = async (name: string) => {
  await waitFor(() => expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name }));
};

beforeEach(() => {
  connected = true;
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("saves in My Drive › Walkthru under the name you gave", async () => {
  save.mockResolvedValue({ name: "Level 2 1.pdf", webViewLink: "https://drive.google.com/f" });
  const { onSaved, onClose } = show();
  expect(document.querySelector(".save-drive__way")!.textContent).toBe("My Drive › Walkthru");
  fireEvent.input(screen.getByLabelText("File name"), { target: { value: "Level 2" } });
  await press("Save");
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ name: "Level 2 1.pdf", webUrl: "https://drive.google.com/f", place: "Walkthru" }));
  expect(save.mock.calls[0]![1]).toMatchObject({ ...file, name: "Level 2.pdf" });
  expect(onClose).toHaveBeenCalled();
});

it("opens Google's tab in the press on Connect, and asks again when the sign-in has ended", async () => {
  connected = false;
  const tab = { close: vi.fn() };
  openTab.mockReturnValue(tab);
  connectDrive.mockResolvedValue({ ok: true });
  save.mockRejectedValueOnce(new GoogleDriveSaveError("Connect Google again.", "reconnect"));
  show();
  await press("Connect Google");
  expect(openTab).toHaveBeenCalledWith("Google");
  expect(connectDrive.mock.calls[0]![2]).toMatchObject({ tab });
  await press("Save");
  expect(await screen.findByRole("button", { name: "Connect Google" })).toBeTruthy();
});

it("Cancel stops a save under way and says nothing more", async () => {
  let signal: AbortSignal | undefined;
  save.mockImplementation((_client: unknown, to: { signal: AbortSignal }) => {
    signal = to.signal;
    return new Promise((_resolve, reject) => signal!.addEventListener("abort", () => reject(new Error("stopped"))));
  });
  const { onSaved, onClose, rerender } = show();
  await press("Save");
  await waitFor(() => expect(save).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onClose).toHaveBeenCalled();
  rerender(<></>);
  expect(signal?.aborted).toBe(true);
  expect(onSaved).not.toHaveBeenCalled();
});
