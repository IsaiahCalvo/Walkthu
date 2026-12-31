// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { keepWork } from "@/vendor/survey-home/newImport.js";
import { driveConnections } from "@/lib/microsoft-drive";
import { warmFileLists } from "../file-browser-window";
import { fileListsFor, keepOnlyFileListsOf } from "@/lib/file-lists";
import { NewDocumentPicker } from "./new-document-picker";

vi.mock("@/lib/microsoft-drive", () => ({
  driveConnections: vi.fn(async (): Promise<unknown> => null), isDriveError: () => false,
}));
vi.mock("../file-browser-window", () => ({
  warmFileLists: vi.fn(async () => {}),
  FileBrowserWindow: ({ start, intoName, onClose }: { start: string; intoName: string; onClose: () => void }) =>
    <div>{`Files: ${start}, ${intoName}`}<button type="button" onClick={onClose}>Shut files</button></div>,
}));
const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "me" } } }) },
  schema: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(), rpc: vi.fn().mockReturnThis(),
  limit: vi.fn(), order: vi.fn(),
}));
/** What each question to the database answers, by its name. */
const answers = (rows: Record<string, unknown>) => db.rpc.mockImplementation((name: string) => {
  const answer = Promise.resolve({ data: rows[name] ?? [], error: null });
  const page = { order: () => page, range: () => answer, eq: () => page, limit: db.limit, then: answer.then.bind(answer) };
  return page as never;
});
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

afterEach(() => {
  vi.clearAllMocks();
  db.rpc.mockReset().mockReturnThis();
  keepOnlyFileListsOf(null);
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("offers direct Plot import, prefers an existing transfer and labels the local-only drawing", async () => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
  const project = { id: "project-1", name: "School", role: "owner" };
  const job = (id: string, name: string, file_key: string | null) => ({ id, project_id: "project-1", name, file_key });
  answers({
    plot_list_jobs: [job("direct", "Cloud drawing", "k"), job("sent", "Sent drawing", "k"), job("local", "Local drawing", null)],
    suite_list_transfers: [{ id: "transfer-1", project_id: "project-1", source_app: "plot", target_app: "walkthru", title: "Sent", metadata: { sourceId: "sent" } }],
  });
  keepWork(window.localStorage, "me", { Survey: true, Plot: true });
  render(<NewDocumentPicker userId="me" project={project} onClose={vi.fn()} onFile={vi.fn()} />);
  // jsdom does not implement showModal or close.
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; };
  fireEvent.click(screen.getByRole("button", { name: "Plot" }));
  function row(name: string) {
    return within(screen.getByText(name).closest("li")!);
  }
  await screen.findByText("Cloud drawing");
  expect(row("Cloud drawing").getByRole("link", { name: /Import$/ }).getAttribute("href"))
    .toBe("/import?project=project-1&plotJob=direct");
  expect(row("Sent drawing").getByRole("link", { name: /Import$/ }).getAttribute("href"))
    .toBe("/import?project=project-1&transfer=transfer-1");
  expect(row("Local drawing").getByText("Saved locally in Plot — open in Plot to sync")).toBeTruthy();
  expect(row("Local drawing").getByRole("link", { name: "Open in Plot to export" }).getAttribute("href"))
    .toBe("https://plot.kalvoe.com/?nightly=1&project=project-1&job=local");
  expect(row("Local drawing").queryByRole("link", { name: /Import$/ })).toBeNull();
});

it("lists current Survey documents in the same window (no search), marks unavailable PDFs and switches to Plot", async () => {
  db.order.mockResolvedValueOnce({ data: [
    { id: "a", name: "Level 1", file_path: "/test.pdf" },
    { id: "b", name: "Roof plan", file_path: null },
  ] });
  answers({});
  keepWork(window.localStorage, "me", { Survey: true, Plot: true });
  render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; };
  fireEvent.click(screen.getByRole("button", { name: "Survey" }));
  await screen.findByText("Level 1");
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(db.is).toHaveBeenCalledWith("superseded_by", null);
  expect(db.eq).toHaveBeenCalledWith("user_id", "me");
  expect(screen.getByText("No PDF is available for this document.")).toBeTruthy();
  const roof = within(screen.getByText("Roof plan").closest("li")!);
  expect(roof.queryByRole("button")).toBeNull();
  fireEvent.click(within(screen.getByRole("region", { name: "Survey files" })).getByRole("button", { name: "Survey" }));
  expect(screen.queryByRole("region", { name: "Survey files" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Plot" }));
  await screen.findByText("No Plot jobs in your shared projects.");
});

const rowNames = () => within(screen.getByRole("region", { name: "Import", hidden: true })).getAllByRole("button", { hidden: true }).map((row) => row.getAttribute("aria-label"));

it("offers another app only when the account has work there, and asks for one row of each (KAL-1067)", async () => {
  db.limit.mockResolvedValueOnce({ data: [], error: null }).mockResolvedValueOnce({ data: [{ id: "j" }], error: null });
  render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
  expect(rowNames()).toEqual(["Choose a file", "OneDrive / SharePoint", "Google Drive"]);
  await waitFor(() => expect(rowNames()).toContain("Plot"));
  expect(rowNames()).not.toContain("Survey");
  expect(db.limit.mock.calls).toEqual([[1], [1]]);
  expect(db.rpc).toHaveBeenCalledWith("plot_list_jobs");
  cleanup();
  // Known now: there from the first frame, and not asked again.
  render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
  expect(rowNames()).toContain("Plot");
  await new Promise((done) => setTimeout(done, 20));
  expect(db.limit).toHaveBeenCalledTimes(2);
});

it("asks a guest to sign in on the cloud rows, and offers no app", () => {
  const onSignIn = vi.fn();
  const onClose = vi.fn();
  keepWork(window.localStorage, "me", { Survey: true, Plot: true });
  render(<NewDocumentPicker userId="me" onSignIn={onSignIn} onClose={onClose} onFile={vi.fn()} />);
  expect(rowNames()).toEqual(["Choose a file", "OneDrive / SharePoint", "Google Drive"]);
  fireEvent.click(screen.getByRole("button", { name: "OneDrive / SharePoint", hidden: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onSignIn).toHaveBeenCalledTimes(1);
});

it("keeps the size and turn picked, and takes one dropped file anywhere on the window", () => {
  const onFile = vi.fn();
  render(<NewDocumentPicker onClose={vi.fn()} onFile={onFile} />);
  fireEvent.click(screen.getByRole("button", { name: "Landscape", hidden: true }));
  cleanup();
  render(<NewDocumentPicker onClose={vi.fn()} onFile={onFile} />);
  expect(screen.getByRole("button", { name: "Landscape", hidden: true }).getAttribute("aria-pressed")).toBe("true");
  const dialog = screen.getByRole("dialog", { hidden: true });
  const plan = new File(["x"], "plan.pdf");
  fireEvent.dragEnter(dialog, { dataTransfer: { types: ["Files"], files: [] } });
  expect(screen.getByText("Drop it here")).toBeTruthy();
  fireEvent.drop(dialog, { dataTransfer: { types: ["Files"], files: [plan, plan] } });
  expect(screen.getByRole("alert", { hidden: true }).textContent).toBe("Choose one file at a time.");
  fireEvent.drop(dialog, { dataTransfer: { types: ["Files"], files: [plan] } });
  expect(onFile).toHaveBeenCalledWith(plan, undefined, expect.any(Function));
});

it("stays open with the reason when a file is refused, and closes when one comes in", async () => {
  const onClose = vi.fn();
  const onFile = vi.fn(async (file: File, _project: string | undefined, refused: (words: string) => boolean) => {
    if (file.name === "bad.pdf") refused("This file is empty.");
  });
  render(<NewDocumentPicker onClose={onClose} onFile={onFile} />);
  const drop = (name: string) => fireEvent.drop(screen.getByRole("dialog", { hidden: true }), { dataTransfer: { types: ["Files"], files: [new File(["x"], name)] } });
  drop("bad.pdf");
  expect((await screen.findByRole("alert", { hidden: true })).textContent).toBe("This file is empty.");
  expect(onClose).not.toHaveBeenCalled();
  drop("plan.pdf");
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

it("can be closed while a file comes in, and leaves the reason to the page", async () => {
  const onClose = vi.fn();
  let finish = () => {};
  let shown: boolean | undefined;
  const onFile = (_file: File, _project: string | undefined, refused: (words: string) => boolean) =>
    new Promise<void>((done) => { finish = () => { shown = refused("Couldn\u2019t save this plan."); done(); }; });
  const { rerender } = render(<NewDocumentPicker onClose={onClose} onFile={onFile} />);
  fireEvent.drop(screen.getByRole("dialog", { hidden: true }), { dataTransfer: { types: ["Files"], files: [new File(["x"], "plan.pdf")] } });
  expect(screen.getByRole("status", { hidden: true }).textContent).toBe("Importing into Walkthru\u2026");
  fireEvent.click(screen.getByRole("button", { name: /close/i, hidden: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<NewDocumentPicker open={false} onClose={onClose} onFile={onFile} />);
  await act(async () => { finish(); });
  expect(shown).toBe(false);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("shows an app's last list at once, reads it again behind it, and asks once for all Projects (KAL-1082)", async () => {
  const project = (id: string, role = "owner") => ({ project_id: id, name: `Project ${id}`, role });
  const jobs = [{ id: "j1", project_id: "1", name: "Riser", file_key: "k" }];
  answers({ plot_my_projects: [project("1"), project("2"), project("3", "viewer")], plot_list_jobs: jobs });
  keepWork(window.localStorage, "me", { Survey: false, Plot: true });
  const open = () => {
    render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Plot", hidden: true }));
  };
  open();
  expect(screen.getByRole("status", { name: "Loading Plot files\u2026", hidden: true })).toBeTruthy();
  await screen.findByText("Riser");
  expect(db.rpc.mock.calls.map(([name]) => name).sort()).toEqual(["plot_list_jobs", "plot_my_projects", "suite_list_transfers"]);
  expect(db.rpc).toHaveBeenCalledWith("suite_list_transfers", { p_project_ids: ["1", "2"] });
  cleanup();
  // Seconds later: there from the first frame, and not asked again.
  open();
  expect(screen.getByText("Riser")).toBeTruthy();
  expect(db.rpc).toHaveBeenCalledTimes(3);
  cleanup();
  // Later: still there at once; a new file comes in under it.
  const later = Date.now() + 60_000;
  vi.spyOn(Date, "now").mockReturnValue(later);
  answers({ plot_my_projects: [project("1")], plot_list_jobs: [{ id: "j0", project_id: "1", name: "Atrium", file_key: "k" }, ...jobs] });
  open();
  expect(screen.getByText("Riser")).toBeTruthy();
  await screen.findByText("Atrium");
  expect(screen.getAllByRole("listitem", { hidden: true }).map((row) => row.textContent)).toEqual([expect.stringContaining("Riser"), expect.stringContaining("Atrium")]);
  vi.mocked(Date.now).mockRestore();
});

it("keeps the old rows when they can't be read again, and says so", async () => {
  fileListsFor("me").put("apps/Survey", { rows: [{ id: "a", name: "Level 1", path: "/a.pdf" }] });
  const later = Date.now() + 60_000;
  vi.spyOn(Date, "now").mockReturnValue(later);
  db.order.mockResolvedValueOnce({ data: null, error: new Error("no") });
  keepWork(window.localStorage, "me", { Survey: true, Plot: false });
  render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: "Survey", hidden: true }));
  await screen.findByText("Your Survey files could not be loaded again.");
  expect(screen.getByText("Level 1")).toBeTruthy();
  vi.mocked(Date.now).mockRestore();
});

it("opens the one file window over the drives, and reads the connected ones ahead", async () => {
  vi.mocked(driveConnections).mockResolvedValueOnce({ microsoft: true, google: false });
  render(<NewDocumentPicker userId="me" project={{ id: "p", name: "School", role: "owner" }} onClose={vi.fn()} onFile={vi.fn()} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Connect Google Drive", hidden: true })).toBeTruthy());
  await waitFor(() => expect(warmFileLists).toHaveBeenCalledWith(expect.anything(), { microsoft: true, google: false }));
  fireEvent.click(screen.getByRole("button", { name: "OneDrive / SharePoint", hidden: true }));
  expect(await screen.findByText("Files: recent, School")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Shut files" }));
  fireEvent.click(await screen.findByRole("button", { name: "Connect Google Drive", hidden: true }));
  expect(await screen.findByText("Files: google, School")).toBeTruthy();
});
