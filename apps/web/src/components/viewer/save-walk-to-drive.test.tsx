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
  expect(screen.getAllByRole("radio").map((type) => type.textContent)).toEqual(["PDF", "PowerPoint", "Excel"]);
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
