// @vitest-environment jsdom
// KAL-1088: Settings > Connected services. One row per drive, each with one
// state and one button (KAL-917: Survey had Microsoft twice, as "Reconnect"
// and "Unlink"), then the files that save back, the live workbooks and the AI
// agents. Signing in with Google or Microsoft is in Sign-in and security.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWalkthroughEventListener } from "@/lib/walkthrough-events";
import { openSettings, settingRow } from "@/test/open-settings";

const mocks = vi.hoisted(() => ({ invoke: vi.fn(), rpc: vi.fn(), links: vi.fn(), change: vi.fn(), sheets: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: null }, error: null }), getSession: async () => ({ data: { session: null } }) },
    functions: { invoke: mocks.invoke }, schema: () => ({ rpc: mocks.rpc }),
  }),
}));
vi.mock("@/app/actions/floor-drive-actions", () => ({ myFloorDriveLinksAction: mocks.links, floorDriveSettingsAction: mocks.change }));
vi.mock("@/app/actions/node-sheet-actions", () => ({ myNodeSheetLinksAction: mocks.sheets }));
vi.mock("@/lib/use-cloud-files", () => ({ useCloudFilesOn: () => true }));

const link = {
  floorId: "f1", walkthroughId: "w1", walkName: "Lobby walk", name: "Level 1.pdf", webUrl: null, lastSavedAt: null, syncMinutes: 5, syncOff: false,
};
const drives = (microsoft: object, google: object) => ({ data: { microsoft, google }, error: null });
beforeEach(() => {
  mocks.invoke.mockResolvedValue(drives({ connected: false }, { connected: false }));
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  mocks.links.mockResolvedValue({ ok: true, links: [] });
  mocks.sheets.mockResolvedValue({ ok: true, links: [] });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const mock of Object.values(mocks)) mock.mockReset();
});

describe("Your files", () => {
  it("gives each drive one row, one state and one button, and asks before it disconnects", async () => {
    mocks.invoke.mockResolvedValue(drives({ connected: false }, { connected: true, email: "me@gmail.test" }));
    openSettings("connected-services");
    expect(await within(settingRow("google-drive")).findByText("me@gmail.test")).toBeTruthy();
    expect(within(settingRow("onedrive")).getByRole("button").textContent).toBe("Connect");
    const off = within(settingRow("google-drive")).getByRole("button", { name: "Disconnect Google Drive" });
    fireEvent.click(off);
    const ask = await screen.findByRole("alertdialog", { name: "Disconnect Google Drive?" });
    expect(ask.textContent).toContain("Nothing in Google Drive is deleted.");
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(mocks.invoke).toHaveBeenCalledTimes(1);
    fireEvent.click(off);
    await act(async () => fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Disconnect" })));
    await waitFor(() => expect(settingRow("google-drive").textContent).toContain("Not connected"));
  });

  it("a check that failed never says not connected, and offers it again (#1061)", async () => {
    mocks.invoke.mockResolvedValue({ data: null, error: { context: { status: 409, json: async () => ({ error: "Connect Microsoft again to continue.", code: "reconnect" }) } } });
    openSettings("connected-services");
    expect(await within(settingRow("google-drive")).findByText("We couldn’t check this. Check your connection.")).toBeTruthy();
    expect(screen.queryByText(/The sign-in ran out/)).toBeNull();
    expect(screen.queryByText("Not connected")).toBeNull();
    mocks.invoke.mockResolvedValue(drives({ connected: false }, { connected: true, email: "me@gmail.test" }));
    fireEvent.click(within(settingRow("google-drive")).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("me@gmail.test")).toBeTruthy();
  });

  it("waiting for a company's page can be cancelled, and a blocked tab says so", async () => {
    mocks.invoke.mockResolvedValue({ data: { url: "https://login.test/x", microsoft: { connected: false }, google: { connected: false } }, error: null });
    const tab = { closed: false, close: vi.fn(), location: { href: "" }, opener: null };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    openSettings("connected-services");
    fireEvent.click(await screen.findByRole("button", { name: "Connect OneDrive" }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Say yes on the Microsoft page in the new tab.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel connecting OneDrive" }));
    expect((screen.getByRole("button", { name: "Connect OneDrive" }) as HTMLButtonElement).disabled).toBe(false);
    open.mockReturnValue(null);
    fireEvent.click(screen.getByRole("button", { name: "Connect Google Drive" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Your browser stopped the Google sign-in tab/);
  });
});

describe("Files that save back", () => {
  const pick = async (words: string) => {
    fireEvent.click(await screen.findByRole("button", { name: /Save Level 1.pdf back to OneDrive/ }));
    await act(async () => fireEvent.click(screen.getByRole("option", { name: words })));
  };

  it("changes how often, and tells the walk that may be open behind it", async () => {
    mocks.links.mockResolvedValue({ ok: true, links: [link] });
    mocks.change.mockResolvedValue({ ok: true, link: { ...link, syncMinutes: 15 } });
    const told = vi.fn();
    const stop = addWalkthroughEventListener("walkthrough.drive-link.changed", ({ detail }) => told(detail.walkthroughId, detail.link.syncMinutes));
    openSettings("connected-services");
    expect(await screen.findByText("Lobby walk. Saves to OneDrive after your next change.")).toBeTruthy();
    await pick("Every 15 min");
    expect(mocks.change).toHaveBeenCalledWith("w1", "f1", { syncOff: false, syncMinutes: 15 });
    expect(told).toHaveBeenCalledWith("w1", 15);
    stop();
  });

  it("puts the choice back and says why when the server says no", async () => {
    mocks.links.mockResolvedValue({ ok: true, links: [link] });
    mocks.change.mockResolvedValue({ ok: false, reason: "Could not change saving back. Try again." });
    openSettings("connected-services");
    await pick("Off");
    expect(mocks.change).toHaveBeenCalledWith("w1", "f1", { syncOff: true });
    expect((await screen.findByRole("alert")).textContent).toContain("Could not change that file.");
    expect(document.querySelector("[data-save-back]")!.getAttribute("data-save-back")).toBe("5");
  });

  it("never calls a list that did not load empty", async () => {
    mocks.links.mockResolvedValue({ ok: false, reason: "The server could not read them." });
    openSettings("connected-services");
    expect((await within(settingRow("save-back")).findByRole("alert")).textContent).toContain("The server could not read them.");
    expect(screen.queryByText(/Open a PDF from OneDrive/)).toBeNull();
    mocks.links.mockResolvedValue({ ok: true, links: [] });
    fireEvent.click(within(settingRow("save-back")).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/Open a PDF from OneDrive/)).toBeTruthy();
  });
});

describe("Live workbooks and AI agents", () => {
  it("lists each workbook with its document, and opens it", async () => {
    mocks.sheets.mockResolvedValue({ ok: true, links: [{ walkthroughId: "w1", walkName: "Lobby walk", name: "Devices.xlsx", webUrl: "https://sheet.test/1", lastSyncedAt: null }] });
    openSettings("connected-services");
    expect(await screen.findByText("Lobby walk · Not synced yet")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Devices.xlsx" }).getAttribute("href")).toBe("https://sheet.test/1");
  });

  it("says what an agent may do, and takes it out only after asking", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ id: "a1", agent_name: "Claude", scopes: ["read", "write"], allowed_apps: ["survey", "walkthru"], last_used_at: null }], error: null });
    openSettings("connected-services");
    expect(await screen.findByText("Can read and change · Survey, Walkthru · never used")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove Claude" }));
    const ask = await screen.findByRole("alertdialog", { name: "Remove Claude?" });
    expect(mocks.rpc).not.toHaveBeenCalledWith("revoke_agent_link", expect.anything());
    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Remove" })));
    expect(mocks.rpc).toHaveBeenCalledWith("revoke_agent_link", { p_id: "a1" });
    await waitFor(() => expect(settingRow("agents").textContent).toContain("shows here once you let it in"));
  });
});
