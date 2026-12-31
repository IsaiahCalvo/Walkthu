// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const exportWalk = vi.fn();
const showToast = vi.fn();
const saveToOneDrive = vi.fn();
let failure: string | null = null;

vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast: (...args: unknown[]) => showToast(...args) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
// Nothing waits on this device here (job-file-menu-item.waits.test.tsx).
vi.mock("@/lib/send-work-first", () => ({ sendWorkFirst: async () => "" }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ canExport: true, exportWalk, lastFailure: () => failure }),
}));
const entries = [0, 1, 2].map((pageIndex) => ({ key: `f:${pageIndex}`, floorId: "f", pageIndex, nodeCount: pageIndex === 1 ? 2 : 0 }));
vi.mock("./export-pages", () => ({
  readExportPages: () => ({ entries, activePageKey: "f:2" }),
  pagesWithSourceMarks: async () => new Set(),
}));
vi.mock("./floor-rail-sheet-marks", () => ({ useSheetMarks: () => ({ marksOf: () => undefined }) }));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  microsoftStatus: async () => ({ connected: true, email: "someone@example.com" }),
}));

import { XLSX_CONTENT_TYPE } from "@/lib/xlsx-content-type";
import { SaveWalkToDrive } from "./save-walk-to-drive";

const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Collier-annotated.pdf" });
const show = () => {
  const onClose = vi.fn();
  render(<SaveWalkToDrive drive="onedrive" walkthroughId="w1" floors={[]} activeFloorId="f1" title="Collier" onClose={onClose} />);
  return onClose;
};
const press = async () => {
  await waitFor(() => expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
};
const nameNow = () => (screen.getByLabelText("File name") as HTMLInputElement).value;

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  failure = null;
});

it("makes the marked-up PDF once Save is pressed, then says where it went with a button that opens it", async () => {
  exportWalk.mockResolvedValue(built());
  saveToOneDrive.mockResolvedValue({ name: "Collier-annotated 1.pdf", webUrl: "https://od.example/p" });
  const onClose = show();
  expect(nameNow()).toBe("Collier-annotated");
  expect(exportWalk).not.toHaveBeenCalled();
  await press();
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(
    "Saved Collier-annotated 1.pdf to OneDrive, in the Walkthru folder.", "success",
    { action: { label: "Open in OneDrive", onClick: expect.any(Function) } },
  ));
  expect(onClose).toHaveBeenCalled();
  expect(exportWalk.mock.calls[0]![0]).toBe("save");
  const request = saveToOneDrive.mock.calls[0]![1] as { name: string; bytes: Uint8Array; folder: string };
  expect(request).toMatchObject({ name: "Collier-annotated.pdf", folder: "Walkthru" });
  expect(Array.from(request.bytes)).toEqual([37, 80, 68, 70]);
});

it("saves the Excel node list from the same window", async () => {
  saveToOneDrive.mockResolvedValue({ name: "Collier - nodes.xlsx", webUrl: null });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("xlsx", { headers: { "Content-Type": XLSX_CONTENT_TYPE } })));
  show();
  expect([...document.querySelectorAll("[data-type]")].map((type) => type.textContent)).toEqual(["PDF", "PowerPoint", "Excel"]);
  fireEvent.click(screen.getByRole("radio", { name: "Excel" }));
  expect(nameNow()).toBe("Collier - nodes");
  await press();
  await waitFor(() => expect(showToast).toHaveBeenCalledWith("Saved Collier - nodes.xlsx to OneDrive, in the Walkthru folder.", "success", {}));
  expect(exportWalk).not.toHaveBeenCalled();
});

it("saves nothing when the PDF could not be made, shows why, and can try again", async () => {
  exportWalk.mockResolvedValueOnce(null).mockResolvedValueOnce(built());
  failure = "The source PDF is too large to export safely.";
  saveToOneDrive.mockResolvedValue({ name: "Collier-annotated.pdf", webUrl: null });
  show();
  await press();
  expect((await screen.findByRole("alert")).textContent).toBe(failure);
  expect(saveToOneDrive).not.toHaveBeenCalled();
  await press();
  await waitFor(() => expect(saveToOneDrive).toHaveBeenCalled());
});

// KAL-1076: the save window gives Export PDF's own choices, as Survey's does.
it("saves the pages picked, and the name says which", async () => {
  exportWalk.mockResolvedValue(built());
  saveToOneDrive.mockResolvedValue({ name: "Collier-p3.pdf", webUrl: null });
  show();
  expect(screen.getByText("All pages, editable marks")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Change pages" }));
  fireEvent.click(screen.getByRole("radio", { name: "This page (3)" }));
  expect(screen.getByText("1 page, editable marks")).toBeTruthy();
  expect(nameNow()).toBe("Collier-annotated-p3");
  fireEvent.click(screen.getByRole("radio", { name: /^Plain/ }));
  expect(nameNow()).toBe("Collier-p3");
  await press();
  await waitFor(() => expect(saveToOneDrive).toHaveBeenCalled());
  expect(exportWalk).toHaveBeenCalledWith("save", { marks: "plain", pages: [3] });
});

it("saves nothing while the pages typed are not pages of the walk", async () => {
  show();
  fireEvent.click(screen.getByRole("button", { name: "Change pages" }));
  fireEvent.click(screen.getByRole("radio", { name: "Choose pages" }));
  fireEvent.change(screen.getByLabelText("Pages to export"), { target: { value: "2-9" } });
  expect(screen.getByText("No pages picked, editable marks")).toBeTruthy();
  await press();
  expect((await screen.findByRole("alert")).textContent).toBe("This PDF has pages 1 to 3.");
  expect(exportWalk).not.toHaveBeenCalled();
});

it("says what goes in the Excel file, with nothing to change", () => {
  show();
  fireEvent.click(screen.getByRole("radio", { name: "Excel" }));
  expect(screen.getByText("All Nodes")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Change pages" })).toBeNull();
});
