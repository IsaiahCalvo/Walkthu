// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { newDeviceWalkthrough, type DeviceWalkthrough } from "@/lib/device-walkthrough/model";

let frame: ReturnType<typeof useWalkAccount> = null;
const kept = new Map<string, DeviceWalkthrough>();
vi.mock("@/lib/device-walkthrough/store", async (original) => ({
  ...(await original<typeof import("@/lib/device-walkthrough/store")>()),
  listDeviceWalkthroughs: async () => [...kept.values()],
  readDeviceWalkthrough: async (id: string) => kept.get(id) ?? null,
  readDeviceWalkthroughBytes: async (id: string) => (kept.has(id) ? new ArrayBuffer(8) : null),
  removeDeviceWalkthrough: async (id: string) => kept.delete(id),
  addDeviceWalkthrough: async (file: DeviceWalkthrough) => Boolean(kept.set(file.id, file)),
  updateDeviceWalkthrough: async (id: string, change: (file: DeviceWalkthrough) => { file: DeviceWalkthrough; result: unknown }) => {
    const next = change(kept.get(id)!);
    kept.set(id, next.file);
    return next.result;
  },
}));
vi.mock("@/lib/device-cache/live-thumbnail-cache", async (original) => ({
  ...(await original<typeof import("@/lib/device-cache/live-thumbnail-cache")>()),
  loadLiveThumbnail: async () => null,
}));
vi.mock("next/dynamic", () => ({
  default: () => function OpenViewer({ initialData, isActive }: { initialData?: { name: string }; isActive?: boolean }) {
    const held = useWalkAccount();
    if (initialData) frame = held;
    return initialData ? <div data-testid="viewer" data-active={String(isActive)}>{initialData.name}</div> : null;
  },
}));
vi.mock("react-pdf", () => ({
  pdfjs: {
    GlobalWorkerOptions: {},
    getDocument: () => ({ promise: Promise.resolve({ numPages: 1 }), destroy: () => Promise.resolve() }),
  },
}));

import { ACCOUNT_NEEDED_EVENT } from "@/lib/device-walkthrough/account-needed";
import { useWalkAccount } from "@/components/viewer/phone-walk-frame";
import { GuestHome } from "./guest-home";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
function keep(id: string, filename: string) {
  kept.set(id, newDeviceWalkthrough({ id, floorId: `${id}-f`, assetId: `${id}-a`, filename, size: 2048 }));
}
const pdf = (name: string) => new File(["%PDF-1.7 plan"], name, { type: "application/pdf" });
const homeTab = () => screen.getByRole("button", { name: "Home tab" });
const fileTabs = () => screen.queryAllByTestId("tab-pill-walkthrough").map((each) => each.textContent);
const row = (name: string) => screen.getAllByRole("button", { name: new RegExp(name) }).map((each) => each.closest("[data-walkthrough-card]")).find(Boolean)!;

beforeEach(() => {
  kept.clear();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  URL.createObjectURL = vi.fn(() => "blob:plan");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("is the signed-in Home over this device's files, with the Guest face", async () => {
  keep(A, "Level 1.pdf");
  render(<GuestHome />);
  expect(await screen.findByRole("heading", { name: "Documents" })).toBeTruthy();
  expect(screen.getByTestId("home-walkthrough-count").textContent).toBe("1 file");
  expect(screen.getByTestId("device-files-notice").textContent).toContain("only on this device");
  expect(homeTab().getAttribute("aria-current")).toBe("page");
  fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
  const menu = screen.getByRole("menu", { name: "Account menu" });
  expect(within(menu).getByText("Not signed in")).toBeTruthy();
  expect(within(menu).getByRole("menuitem", { name: "Sign in" })).toBeTruthy();
  expect(within(menu).queryByRole("menuitem", { name: "Sign out" })).toBeNull();
});

it("says it once when the sign-in window should open first, and lets go of it", async () => {
  const onDismiss = vi.fn();
  render(<GuestHome startWithSignIn oauthProviders={[]} onDismissSignIn={onDismiss} />);
  const dialog = await screen.findByTestId("auth-dialog");
  expect(dialog.textContent).toContain("Welcome back");
  fireEvent.click(within(dialog).getByRole("button", { name: "Continue without an account" }));
  expect(onDismiss).toHaveBeenCalledTimes(1);
});

it("opens files as tabs, keeps them open side by side, and names the open one in the address", async () => {
  keep(A, "Level 1.pdf");
  keep(B, "Level 2.pdf");
  window.history.replaceState(null, "", `/?file=${A}`);
  render(<GuestHome />);
  await waitFor(() => expect(screen.getByTestId("viewer").textContent).toBe("Level 1"));
  await waitFor(() => expect(kept.get(A)?.openedAt).toBeTruthy());
  fireEvent.click(homeTab());
  expect(window.location.search).toBe("");
  expect((await screen.findAllByText(/just now/i)).length).toBeGreaterThan(0);
  fireEvent.doubleClick(row("Level 2"));
  await waitFor(() => expect(screen.getAllByTestId("viewer")).toHaveLength(2));
  expect(window.location.search).toBe(`?file=${B}`);
  expect(screen.getAllByTestId("viewer").map((each) => each.dataset.active)).toEqual(["false", "true"]);
  expect(fileTabs()).toHaveLength(2);
});

it("lets go of an address whose file is gone, and says so", async () => {
  window.history.replaceState(null, "", `/?file=${A}`);
  render(<GuestHome />);
  expect(await screen.findByText("That file is no longer on this device.")).toBeTruthy();
  expect(window.location.search).toBe("");
  expect(screen.getByText("No documents yet")).toBeTruthy();
});

it("skips what is not a plan and opens the one that is", async () => {
  render(<GuestHome />);
  const drop = await screen.findByTestId("dropzone");
  const files = [new File(["x"], "notes.docx"), pdf("Lobby.pdf")];
  await act(async () => {
    fireEvent.drop(drop, { dataTransfer: { types: ["Files"], files } });
  });
  expect(await screen.findByText("Only PDFs, photos, Excel workbooks and Visio drawings can be added. “notes.docx” was skipped.")).toBeTruthy();
  await waitFor(() => expect(screen.getByTestId("viewer").textContent).toBe("Lobby"));
});

it("deletes from the row's menu with an Undo, and closes its tab", async () => {
  keep(A, "Level 1.pdf");
  window.history.replaceState(null, "", `/?file=${A}`);
  render(<GuestHome />);
  await screen.findByTestId("viewer");
  fireEvent.click(homeTab());
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const remove = () => {
    fireEvent.contextMenu(row("Level 1"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete from this device" }));
  };
  remove();
  expect(screen.getByText("No documents yet")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Undo" }));
  expect(row("Level 1")).toBeTruthy();
  remove();
  await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
  expect(kept.size).toBe(0);
  expect(fileTabs()).toHaveLength(0);
});

it("says what needs an account, with the way to sign in", async () => {
  render(<GuestHome oauthProviders={[]} />);
  await screen.findByText("No documents yet");
  expect(screen.getByRole("button", { name: "Try a sample drawing" })).toBeTruthy();
  act(() => {
    window.dispatchEvent(new CustomEvent(ACCOUNT_NEEDED_EVENT, { detail: { message: "Nodes need an account." } }));
  });
  const note = screen.getByText("Nodes need an account.");
  fireEvent.click(within(note.closest("[role]") as HTMLElement).getByRole("button", { name: "Sign in" }));
  expect(await screen.findByTestId("auth-dialog")).toBeTruthy();
});

it("opens Settings over the file you are in, and closes back to it", async () => {
  keep(A, "Level 1.pdf");
  window.history.replaceState(null, "", `/?file=${A}`);
  render(<GuestHome oauthProviders={[]} />);
  await screen.findByTestId("viewer");
  act(() => frame!.onOpenHome?.("section=settings"));
  const settings = await screen.findByRole("dialog", { name: "Settings" });
  expect(settings.closest("[data-tab-layer]")).toBeNull();
  expect(screen.getByTestId("viewer").dataset.active).toBe("true");
  fireEvent.click(within(settings).getAllByRole("button", { name: "Close" })[0]!);
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Settings" })).toBeNull());
  expect(window.location.search).toBe(`?file=${A}`);
});

it("shows Library as its own empty page, and asks for an account to add to it", async () => {
  render(<GuestHome />);
  await screen.findByText("No documents yet");
  fireEvent.click(await screen.findByRole("button", { name: "Library" }));
  expect(await screen.findByRole("heading", { name: "My library" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Add Category" }));
  expect(await screen.findByText(/library needs a free account/)).toBeTruthy();
});
