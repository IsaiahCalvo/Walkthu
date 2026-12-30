// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { keepWork } from "@/vendor/survey-home/newImport.js";
import { listSuiteTransfers } from "@/lib/suite/suite-transfer";
import { NewDocumentPicker } from "./new-document-picker";

vi.mock("@/lib/suite/suite-transfer", () => ({ listSuiteTransfers: vi.fn() }));
vi.mock("@/lib/microsoft-drive", () => ({
  microsoftStatus: async () => ({ connected: false }), isDriveError: () => false,
}));
vi.mock("./google-drive-picker", () => ({ GoogleDrivePicker: () => null }));
const db = vi.hoisted(() => ({
  auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "me" } } }) },
  schema: vi.fn().mockReturnThis(), from: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(), rpc: vi.fn().mockReturnThis(),
  limit: vi.fn(), order: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("offers direct Plot import, prefers an existing transfer and labels the local-only drawing", async () => {
  vi.stubEnv("NEXT_PUBLIC_RELEASE_CHANNEL", "nightly");
  const project = { id: "project-1", name: "School", role: "owner" };
  vi.mocked(listSuiteTransfers).mockResolvedValue({ transfers: [
    { transferId: "transfer-1", title: "Sent", sourceApp: "plot", metadata: { sourceId: "sent" } },
  ] });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    drawings: [
      { id: "direct", name: "Cloud drawing", hasCloudFile: true },
      { id: "sent", name: "Sent drawing", hasCloudFile: true },
      { id: "local", name: "Local drawing", hasCloudFile: false },
    ],
  })));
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
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ projects: [], nextOffset: null })));
  keepWork(window.localStorage, "me", { Survey: true, Plot: true });
  render(<NewDocumentPicker userId="me" onClose={vi.fn()} onFile={vi.fn()} />);
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; };
  expect(db.order).not.toHaveBeenCalled();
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
  expect(rowNames()).toEqual(["Choose a file", "OneDrive / SharePoint"]);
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
  expect(rowNames()).toEqual(["Choose a file", "OneDrive / SharePoint"]);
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
