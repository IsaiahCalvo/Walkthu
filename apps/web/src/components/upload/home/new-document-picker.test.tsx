// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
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
  is: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn(),
}));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => db }));

afterEach(() => {
  cleanup();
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
  render(<NewDocumentPicker project={project} onClose={vi.fn()} onFile={vi.fn()} onProjectCreated={vi.fn()} />);
  // jsdom does not implement showModal or close.
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; };
  fireEvent.click(screen.getByRole("button", { name: "Plot" }));
  function row(name: string) {
    return within(screen.getByText(name).closest("li")!);
  }
  await screen.findByText("Cloud drawing");
  expect(row("Cloud drawing").getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe("/import?project=project-1&plotJob=direct");
  expect(row("Sent drawing").getByRole("link", { name: "Import into Walkthru" }).getAttribute("href"))
    .toBe("/import?project=project-1&transfer=transfer-1");
  expect(row("Local drawing").getByText("Saved locally in Plot — open in Plot to sync")).toBeTruthy();
  expect(row("Local drawing").getByRole("link", { name: "Open in Plot" }).getAttribute("href"))
    .toBe("https://plot.kalvoe.com/?nightly=1&project=project-1&job=local");
  expect(row("Local drawing").queryByRole("link", { name: "Import into Walkthru" })).toBeNull();
});

it("searches current Survey documents, distinguishes unavailable PDFs and resets the filter for Plot", async () => {
  db.order.mockResolvedValueOnce({ data: [
    { id: "a", name: "Level 1", file_path: "/test.pdf" },
    { id: "b", name: "Roof plan", file_path: null },
  ] });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ projects: [], nextOffset: null })));
  render(<NewDocumentPicker onClose={vi.fn()} onFile={vi.fn()} onProjectCreated={vi.fn()} />);
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { hidden: true });
  dialog.open = true;
  dialog.close = () => { dialog.open = false; };
  fireEvent.click(screen.getByRole("button", { name: "Survey" }));
  const search = await screen.findByRole("searchbox", { name: "Search Survey documents" });
  expect(db.is).toHaveBeenCalledWith("superseded_by", null);
  expect(db.eq).toHaveBeenCalledWith("user_id", "me");
  fireEvent.change(search, { target: { value: " ROOF " } });
  expect(screen.queryByText("Level 1")).toBeNull();
  expect(screen.getByText("No PDF is available for this document.")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Import PDF into Walkthru" }).disabled).toBe(true);
  fireEvent.change(search, { target: { value: "missing" } });
  expect(screen.getByText("No names match your search.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Plot" }));
  await screen.findByText("No Plot drawings in your projects yet.");
  expect(screen.queryByText("No names match your search.")).toBeNull();
});
