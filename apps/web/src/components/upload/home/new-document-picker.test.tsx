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
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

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
