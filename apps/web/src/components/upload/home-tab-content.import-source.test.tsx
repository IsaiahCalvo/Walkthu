// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DEFAULT_USER_PREFERENCES } from "@/lib/user-preferences";
import { keepOnlyFileListsOf } from "@/lib/file-lists";
import { HomeTabContent } from "./home-tab-content";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(), replace: vi.fn(), search: new URLSearchParams(),
  drives: vi.fn(), rpc: vi.fn(), download: vi.fn(), order: vi.fn(),
  eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(),
  schema: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: vi.fn() }),
  useSearchParams: () => mocks.search,
}));
vi.mock("@/lib/upload-flow", () => ({ shownReason: String }));
vi.mock("@/lib/plans-cut-short", () => ({ sendPlanFromBrowser: (file: File) => mocks.upload({ file }) }));
vi.mock("@/lib/microsoft-drive", () => ({
  driveConnections: mocks.drives, isDriveError: () => false,
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => Object.assign(mocks, {
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    storage: { from: () => ({ download: mocks.download }) },
  }),
}));
vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: async () => ({ transfers: [] }) }));
vi.mock("./home/settings-view", () => ({ SettingsView: () => null }));
vi.mock("./home/home-index", () => ({ HomeIndex: () => null }));
vi.mock("./home/use-suite-plan-sync", () => ({ useSuitePlanSync: () => {} }));
vi.mock("./templates-panel", () => ({ TemplatesPanel: () => null }));
vi.mock("./upload-progress-overlay", () => ({ UploadProgressOverlay: () => null }));
vi.mock("@/components/viewer/share-modal", () => ({ ShareModal: () => null }));

function open(source: string) {
  mocks.search = new URLSearchParams({ importSource: source });
  render(<HomeTabContent initialUpdatedAtReferenceTimeMs={0}
    user={{ id: "me", email: null, verifiedDeletionEmail: null, displayName: null,
      preferences: DEFAULT_USER_PREFERENCES, accountPlan: "free", billingPlanId: "free" }}
    walkthroughs={[]} initialWalkthroughPageInfo={{ hasNextPage: false, nextCursor: null }}
    templates={[]} initialWorkspace={null} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.upload.mockReturnValue(new Promise(() => {}));
  mocks.drives.mockResolvedValue({ microsoft: false, google: false });
  mocks.rpc.mockImplementation((name: string) => {
    const data = name === "plot_my_projects"
      ? [{ project_id: "guest", name: "Theirs", role: "viewer" }, { project_id: "editor", name: "Mine", role: "editor" }]
      : name === "plot_list_jobs"
        ? ["guest", "editor"].map((id) => ({ id: "drawing", project_id: id, name: id, file_key: "k" }))
        : [{ id: "sent", project_id: "editor", source_app: "plot", target_app: "walkthru", title: "Sent", metadata: { sourceId: "drawing" } }];
    const answer = Promise.resolve({ data, error: null });
    return Object.assign(answer, { limit: () => answer, order: () => ({ range: () => answer }) });
  });
  vi.stubGlobal("fetch", vi.fn(async () => {
    return Response.json({});
  }));
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) { this.open = true; },
    close(this: HTMLDialogElement) { this.open = false; },
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  keepOnlyFileListsOf(null);
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});

it("preselects Survey, retries a failed read and imports only an available PDF", async () => {
  mocks.order.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ data: [
    { id: "other", name: "Other plan", file_path: null },
    { id: "current", name: "Roof", file_path: "files/roof.pdf" },
  ] });
  mocks.download.mockResolvedValue({ data: new Blob(["synthetic"]) });
  open("survey");
  fireEvent.click(await screen.findByText("Try again"));
  await screen.findByText("Other plan");
  expect(mocks.is).toHaveBeenCalledWith("superseded_by", null);
  expect(mocks.eq).toHaveBeenCalledWith("archived", false);
  expect(mocks.eq).toHaveBeenCalledWith("user_id", "me");
  const other = within(screen.getByText("Other plan").closest("li")!);
  expect(other.queryByRole("button")).toBeNull();
  // The whole row imports its file.
  fireEvent.click(within(screen.getByText("Roof").closest("li")!).getByRole("button", { name: /Import$/ }));
  await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
  expect(mocks.upload.mock.calls[0][0].file.name).toBe("Roof.pdf");
  expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/", { scroll: false });
});

it("preselects Plot and blocks viewer imports while preserving an editor's existing transfer", async () => {
  open("plot");
  const guest = within((await screen.findByText("guest")).closest("li")!);
  expect(guest.queryByText("Import")).toBeNull();
  expect(guest.getByText("Open in Plot to export")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Import$/ }).getAttribute("href")).toBe("/import?project=editor&transfer=sent");
});

it("offers only the web file picker, waits for a file and routes it through the existing uploader", async () => {
  open("file");
  const input = screen.getByLabelText("Choose file");
  expect(screen.queryByText("Survey")).toBeNull();
  expect(input.getAttribute("accept")).toContain(".pdf");
  fireEvent.change(input, { target: { files: [] } });
  expect(mocks.upload).not.toHaveBeenCalled();
  const file = new File(["synthetic"], "Plan.pdf", { type: "application/pdf" });
  let answer = (_result: unknown) => {};
  mocks.upload.mockReturnValue(new Promise((done) => { answer = done; }));
  fireEvent.change(input, { target: { files: [file] } });
  expect(mocks.upload.mock.calls[0][0].file).toBe(file);
  // It waits for the file, says why one is refused (KAL-1067), and goes once one is in.
  answer({ ok: false, reason: "This file is empty.", code: "empty" });
  expect((await screen.findByRole("alert")).textContent).toBe("This file is empty.");
  mocks.upload.mockResolvedValue({ ok: true, walkthroughId: "walk", floorId: "floor" });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it.each([["drive", "Connect Google Drive"], ["microsoft", "Connect OneDrive / SharePoint"]])(
  "preselects only %s, requires a gesture to connect and clears the source on close", async (source, label) => {
    const popup = vi.spyOn(window, "open").mockReturnValue(null);
    open(source);
    expect(await screen.findByRole("button", { name: label })).toBeTruthy();
    expect(screen.queryByRole("button", { name: source === "drive" ? /OneDrive/ : /Google/ })).toBeNull();
    expect(screen.queryByLabelText("Choose file")).toBeNull();
    expect(popup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith("/", { scroll: false });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.upload).not.toHaveBeenCalled();
    popup.mockRestore();
  },
);

it("does not open or import from an arbitrary query value", () => {
  open("https://other.invalid/");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(mocks.upload).not.toHaveBeenCalled();
});
