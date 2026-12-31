// @vitest-environment jsdom
// The file window in Walkthru's dialog (KAL-1082): what a pick, a sign-in and
// Google's own window do. The window itself is tested in Survey, its source.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fileListsFor, keepOnlyFileListsOf } from "@/lib/file-lists";
import { FileBrowserWindow, warmFileLists } from "./file-browser-window";

const mocks = vi.hoisted(() => ({
  call: vi.fn(), open: vi.fn(), connect: vi.fn(), google: vi.fn(), pick: vi.fn(), picker: vi.fn(() => true),
  GoogleError: class extends Error { constructor(message: string, readonly code: string | null = null) { super(message); } },
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/lib/microsoft-drive", () => ({
  OFFLINE: "offline", GOOGLE_OFFLINE: "google offline",
  driveCall: (_client: unknown, action: string, body: unknown) => mocks.call(action, body),
  isDriveError: (answer: { error?: string }) => Boolean(answer?.error),
  openDrivePdf: (_client: unknown, file: unknown) => mocks.open(file),
  connectDrive: (_client: unknown, provider: string, options: unknown) => mocks.connect(provider, options),
}));
vi.mock("@/lib/google-drive", () => ({ GoogleDriveSaveError: mocks.GoogleError, openGooglePdf: (_client: unknown, file: unknown) => mocks.google(file) }));
vi.mock("@/lib/google-picker", () => ({ hasGooglePicker: mocks.picker, pickInGoogle: (_client: unknown, options: unknown) => mocks.pick(options) }));
vi.mock("./microsoft-code-box", () => ({ MicrosoftCodeBox: ({ onDone }: { onDone: () => void }) => <button type="button" onClick={onDone}>Code works</button> }));

const plan = { driveId: "d", itemId: "1", name: "Plan.pdf", kind: "pdf", size: 2048 };
const file = new File(["x"], "Plan.pdf");
const onPicked = vi.fn();
const onClose = vi.fn();
const mount = (props: Partial<Parameters<typeof FileBrowserWindow>[0]> = {}) =>
  render(<FileBrowserWindow userId="me" onPicked={onPicked} onClose={onClose} {...props} />);

beforeEach(() => {
  mocks.call.mockResolvedValue({ files: [plan] });
  mocks.open.mockResolvedValue(file);
  onPicked.mockResolvedValue(null);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.picker.mockReturnValue(true);
  keepOnlyFileListsOf(null);
});

it("hands the picked file over and closes; a refusal stays in the window, in words", async () => {
  mount({ intoName: "North tower" });
  expect(screen.getByRole("dialog", { name: "Add a file to North tower" })).toBeTruthy();
  onPicked.mockResolvedValueOnce("This file is empty.");
  fireEvent.click(await screen.findByRole("button", { name: /Plan\.pdf/ }));
  await screen.findByText(/This file is empty/);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Plan\.pdf/ }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(onPicked).toHaveBeenLastCalledWith(file);
  expect(mocks.open).toHaveBeenLastCalledWith(expect.objectContaining({ driveId: "d", itemId: "1" }));
});

it("can be closed once the file is here, and not while it is on its way", async () => {
  let arrive = (_file: File) => {};
  mocks.open.mockReturnValueOnce(new Promise((done) => { arrive = done; }));
  onPicked.mockReturnValueOnce(new Promise(() => {}));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /Plan\.pdf/ }));
  const close = () => screen.getByRole<HTMLButtonElement>("button", { name: "Close" });
  await waitFor(() => expect(close().disabled).toBe(true));
  await act(async () => arrive(file));
  expect(close().disabled).toBe(false);
});

it("connects inside the window: Open it again asks anew, and a typed code finishes it", async () => {
  let linked = false;
  mocks.call.mockImplementation(async () => (linked ? { files: [plan] } : { error: "Connect Microsoft first.", code: "not_connected" }));
  mocks.connect.mockReturnValue(new Promise(() => {}));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Connect Microsoft" }));
  expect(mocks.connect).toHaveBeenCalledWith("msgraph", expect.anything());
  fireEvent.click(await screen.findByRole("button", { name: "Open it again" }));
  expect(mocks.connect).toHaveBeenCalledTimes(2);
  expect(mocks.connect.mock.calls[0][1].cancelled()).toBe(true);
  expect(mocks.connect.mock.calls[1][1].cancelled()).toBe(false);
  linked = true;
  fireEvent.click(screen.getByRole("button", { name: "Code works" }));
  await screen.findByRole("button", { name: /Plan\.pdf/ });
  expect(mocks.connect.mock.calls[1][1].cancelled()).toBe(true);
});

it("says why a sign-in did not work, and asks for a new one when it ended during a pick", async () => {
  mount();
  mocks.open.mockResolvedValueOnce({ error: "Your Microsoft sign-in has ended.", code: "reconnect" });
  fireEvent.click(await screen.findByRole("button", { name: /Plan\.pdf/ }));
  mocks.connect.mockResolvedValueOnce({ ok: false, error: "You stopped before saying yes." });
  fireEvent.click(await screen.findByRole("button", { name: /^(Rec|C)onnect Microsoft/ }));
  await screen.findByText(/You stopped before saying yes/);
  expect(onPicked).not.toHaveBeenCalled();
});

it("steps aside for Google's own window, and opens what was picked there", async () => {
  let answer = (_file: unknown) => {};
  mocks.pick.mockImplementation(({ onShown }: { onShown: () => void }) => { onShown(); return new Promise((done) => { answer = done; }); });
  mocks.google.mockResolvedValue(file);
  mount({ start: "google" });
  const card = () => document.querySelector("[data-file-browser]")!;
  fireEvent.click(await screen.findByText("Browse Google Drive"));
  await waitFor(() => expect(card().hasAttribute("data-set-aside")).toBe(true));
  await act(async () => answer(null));
  expect(card().hasAttribute("data-set-aside")).toBe(false);
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByText("Browse Google Drive"));
  await act(async () => answer({ provider: "google", driveId: "google", itemId: "g", name: "Doors.pdf" }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(mocks.google).toHaveBeenCalledWith({ id: "g", name: "Doors.pdf" });
});

it("has no Browse Google Drive in a build without Google's window", async () => {
  mocks.picker.mockReturnValue(false);
  mount({ start: "google" });
  await screen.findByRole("button", { name: /Plan\.pdf/ });
  expect(screen.queryByText("Browse Google Drive")).toBeNull();
});

it("shows what was read ahead at once, and one account never sees another's", async () => {
  await warmFileLists(fileListsFor("me"), { microsoft: true, google: false });
  expect(mocks.call).toHaveBeenCalledTimes(1);
  mocks.call.mockReturnValue(new Promise(() => {}));
  mount();
  expect(screen.getByRole("button", { name: /Plan\.pdf/ })).toBeTruthy();
  cleanup();
  mount({ userId: "you" });
  expect(screen.queryByRole("button", { name: /Plan\.pdf/ })).toBeNull();
  expect(Object.keys(window.localStorage).some((key) => key.includes("me"))).toBe(true);
  keepOnlyFileListsOf("you");
  expect(Object.keys(window.localStorage).filter((key) => key.startsWith("kalvoe.file-lists."))).toEqual([]);
});

it("goes one folder up on Back before it shuts", async () => {
  mocks.call.mockImplementation(async (_action: string, body: { folder?: string }) => (body.folder ? { folder: body.folder, files: [plan] } : { folders: ["Drawings"] }));
  const back = () => act(async () => {
    window.history.back();
    await new Promise((done) => setTimeout(done, 50));
  });
  mount({ start: "mine" });
  fireEvent.click(await screen.findByRole("button", { name: /Drawings/ }));
  await screen.findByRole("button", { name: /Plan\.pdf/ });
  await back();
  await screen.findByRole("button", { name: /Drawings/ });
  expect(onClose).not.toHaveBeenCalled();
  await back();
  expect(onClose).toHaveBeenCalledOnce();
});
