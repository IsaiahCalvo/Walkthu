// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CLAIM_KEY } from "@/lib/microsoft-drive";
import { GoogleDrivePicker } from "./google-drive-picker";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ functions: { invoke } }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("connects, lists granted PDFs and downloads through sheet-sync without a Picker key", async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_PICKER_API_KEY", undefined);
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  const tab = { opener: {}, location: { href: "" }, closed: false, close: vi.fn() };
  vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const consent = "https://accounts.google.com/consent";
  const download = "https://www.googleapis.com/drive/v3/files/plan-id?alt=media";
  invoke.mockImplementation(async (_endpoint, { body }) => ({
    data: {
      status: { google: { connected: false } },
      connect: { url: consent },
      claim: { ok: true },
      drivePickerToken: { accessToken: "list-token", appId: null },
      driveOpen: { accessToken: "pdf-token", downloadUrl: download, name: "Floor plan.pdf" },
    }[body.action as string],
    error: null,
  }));
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ files: [{ id: "plan-id", name: "Floor plan.pdf" }] }))
    .mockResolvedValueOnce(new Response("%PDF-1.7"));
  vi.stubGlobal("fetch", fetch);
  const picked = vi.fn();

  const onPickerVisibility = vi.fn();
  const { container } = render(<GoogleDrivePicker onPicked={picked} onPickerVisibility={onPickerVisibility} />);
  // No word until the server has answered, then Connect, as in Survey and Plot (KAL-1067).
  expect(screen.getByRole("button", { name: "Google Drive" })).toBeTruthy();
  await act(async () => {});
  const connect = screen.getByRole<HTMLButtonElement>("button", { name: "Connect Google Drive" });
  expect(connect.disabled).toBe(false);
  await act(async () => {});
  await act(async () => { fireEvent.click(connect); });
  expect(tab.location.href).toBe(consent);
  expect(onPickerVisibility).toHaveBeenCalledWith(true);
  expect(within(container).queryByRole("status")).toBeNull();
  localStorage.setItem(CLAIM_KEY, JSON.stringify({ provider: "google", code: "TEST-CODE", at: Date.now() }));
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  vi.useRealTimers();
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; }; // jsdom has none
  expect(within(container).queryByText("Floor plan.pdf")).toBeNull();
  fireEvent.click(await within(dialog).findByRole("button", { name: "Floor plan.pdf" }));

  await waitFor(() => expect(picked).toHaveBeenCalledWith(expect.objectContaining({ name: "Floor plan.pdf", type: "application/pdf" })));
  expect(invoke.mock.calls.map(([name, options]) => [name, options.body.action, options.body.provider])).toEqual([
    ["sheet-sync", "status", "google"], ["sheet-sync", "connect", "google"], ["sheet-sync", "claim", "google"],
    ["sheet-sync", "drivePickerToken", "google"], ["sheet-sync", "driveOpen", "google"],
  ]);
  expect(onPickerVisibility).toHaveBeenLastCalledWith(false); // back to New / Import
  expect(invoke.mock.calls[4][1].body.itemId).toBe("plan-id");
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toContain("application/pdf");
  expect(fetch.mock.calls[1][0].href).toBe(download);
  expect(fetch.mock.calls[1][1].headers.Authorization).toBe("Bearer pdf-token");
});


it("opens Google’s picker directly and returns to the import menu on cancel", async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_PICKER_API_KEY", "picker-key");
  invoke.mockImplementation(async (_endpoint, { body }) => ({
    data: body.action === "status" ? { google: { connected: true } } : { accessToken: "list-token", appId: "app-id" },
    error: null,
  }));
  const setVisible = vi.fn();
  const builder = {
    addView: vi.fn().mockReturnThis(),
    setOrigin: vi.fn().mockReturnThis(),
    setOAuthToken: vi.fn().mockReturnThis(),
    setDeveloperKey: vi.fn().mockReturnThis(),
    setAppId: vi.fn().mockReturnThis(),
    setCallback: vi.fn().mockReturnThis(),
    build: vi.fn(() => ({ setVisible })),
  };
  const view = {
    setMimeTypes: vi.fn().mockReturnThis(),
    setIncludeFolders: vi.fn().mockReturnThis(),
    setSelectFolderEnabled: vi.fn().mockReturnThis(),
  };
  vi.stubGlobal("google", { picker: {
    ViewId: { DOCS: "docs" },
    DocsView: function () { return view; },
    PickerBuilder: function () { return builder; },
  } });
  const onPickerVisibility = vi.fn();
  const picked = vi.fn();
  render(<GoogleDrivePicker onPicked={picked} onPickerVisibility={onPickerVisibility} />);

  fireEvent.click(await screen.findByRole("button", { name: "Google Drive" }));
  await waitFor(() => expect(setVisible).toHaveBeenCalledWith(true));
  expect(view.setMimeTypes).toHaveBeenCalledWith(expect.stringMatching(/^application\/pdf,.*spreadsheetml\.sheet/));
  await act(async () => { builder.setCallback.mock.calls[0][0]({ action: "cancel" }); });
  expect(onPickerVisibility.mock.calls).toEqual([[true], [false]]);
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Google Drive" }));
  expect(picked).not.toHaveBeenCalled();
});

it("a click before the first answer never opens a sign-in tab, and an ended sign-in offers Connect in the dialog (KAL-977)", async () => {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  invoke.mockImplementation(async (_endpoint, { body }) => body.action === "drivePickerToken"
    ? { data: null, error: { context: { status: 409, json: async () => ({ error: "Google needs you to connect again.", code: "reconnect" }) } } }
    : { data: null, error: { name: "FunctionsFetchError" } });
  render(<GoogleDrivePicker onPicked={vi.fn()} onPickerVisibility={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Google Drive" }));
  expect(open).not.toHaveBeenCalled();
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; }; // jsdom has none
  expect((await within(dialog).findByRole("alert")).textContent).toBe("Google needs you to connect again.");
  // The tab is blocked: said at once, and the button stays for another try.
  fireEvent.click(within(dialog).getByRole("button", { name: "Connect Google Drive" }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(within(dialog).getByRole("alert").textContent).toMatch(/Your browser stopped the Google sign-in tab/);
  expect(within(dialog).getByRole("button", { name: "Connect Google Drive" })).toBeTruthy();
});

it("loads the list again by itself when the signal comes back (KAL-1018)", async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_PICKER_API_KEY", undefined);
  let off = true;
  invoke.mockImplementation(async (_endpoint, { body }) => {
    if (body.action === "status") return { data: { google: { connected: true } }, error: null };
    return off
      ? { data: null, error: { name: "FunctionsFetchError" } }
      : { data: { accessToken: "list-token", appId: null }, error: null };
  });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ files: [{ id: "plan-id", name: "Floor plan.pdf" }] })));
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  render(<GoogleDrivePicker onPicked={vi.fn()} onPickerVisibility={vi.fn()} />);
  await act(async () => {});
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Google Drive" })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(screen.getByRole("button", { name: "Try again", hidden: true })).toBeTruthy();
  off = false;
  await act(async () => { window.dispatchEvent(new Event("online")); });
  await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
  expect(screen.getByRole("button", { name: "Floor plan.pdf", hidden: true })).toBeTruthy();
});

it("lists Excel and Visio files, and downloads one straight from Google (KAL-1074)", async () => {
  vi.stubEnv("NEXT_PUBLIC_GOOGLE_PICKER_API_KEY", undefined);
  invoke.mockImplementation(async (_endpoint, { body }) => ({
    data: { status: { google: { connected: true } }, drivePickerToken: { accessToken: "list-token", appId: null } }[body.action as string],
    error: null,
  }));
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ files: [{ id: "x1", name: "Nodes.xlsx" }] }))
    .mockResolvedValueOnce(new Response("PK"));
  vi.stubGlobal("fetch", fetch);
  const picked = vi.fn();
  render(<GoogleDrivePicker onPicked={picked} onPickerVisibility={vi.fn()} />);
  await act(async () => {});
  fireEvent.click(screen.getByRole("button", { name: /Google Drive/ }));
  fireEvent.click(await screen.findByText("Nodes.xlsx"));
  await waitFor(() => expect(picked).toHaveBeenCalledWith(expect.objectContaining({
    name: "Nodes.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })));
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get("q")).toContain("spreadsheetml.sheet");
  expect(String(fetch.mock.calls[1][0])).toBe("https://www.googleapis.com/drive/v3/files/x1?alt=media&supportsAllDrives=true");
});
