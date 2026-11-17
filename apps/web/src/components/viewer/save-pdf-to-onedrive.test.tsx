// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const exportActiveFloor = vi.fn();
const saveToOneDrive = vi.fn();
const connectMicrosoft = vi.fn();
let flagOn = true;
let pdfState: { status: string; error: string | null } = { status: "idle", error: null };

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/upload/microsoft-code-box", () => ({ MicrosoftCodeBox: () => null }));
vi.mock("@/lib/use-web-feature", () => ({ useWebFeatureOn: () => flagOn }));
vi.mock("./use-pdf-export", () => ({
  usePdfExport: () => ({ ...pdfState, canExport: true, exportActiveFloor }),
}));
vi.mock("@/lib/microsoft-drive", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/microsoft-drive")>()),
  saveToOneDrive: (...args: unknown[]) => saveToOneDrive(...args),
  connectMicrosoft: (...args: unknown[]) => connectMicrosoft(...args),
}));

import { SavePdfToOneDrive } from "./save-pdf-to-onedrive";

const props = { walkthroughId: "w1", floors: [], activeFloorId: "f1", title: "Collier" };
const built = () => ({ blob: new Blob([new Uint8Array([37, 80, 68, 70])], { type: "application/pdf" }), fileName: "Level 2 (annotated).pdf" });

describe("SavePdfToOneDrive", () => {
  afterEach(() => {
    cleanup();
    exportActiveFloor.mockReset();
    saveToOneDrive.mockReset();
    connectMicrosoft.mockReset();
    flagOn = true;
    pdfState = { status: "idle", error: null };
  });

  it("saves the marked-up PDF in OneDrive and links to it", async () => {
    exportActiveFloor.mockResolvedValue(built());
    saveToOneDrive.mockResolvedValue({ name: "Level 2 (annotated) 1.pdf", webUrl: "https://od.example/p" });
    render(<SavePdfToOneDrive {...props} />);

    fireEvent.click(screen.getByRole("menuitem", { name: "Save PDF to OneDrive" }));

    const link = await screen.findByRole("link", { name: "Level 2 (annotated) 1.pdf" });
    expect(link.getAttribute("href")).toBe("https://od.example/p");
    expect(exportActiveFloor).toHaveBeenCalledWith("build");
    const [, request] = saveToOneDrive.mock.calls[0] as [unknown, { name: string; bytes: Uint8Array }];
    expect(request.name).toBe("Level 2 (annotated).pdf");
    expect(Array.from(request.bytes)).toEqual([37, 80, 68, 70]);
  });

  it("connects Microsoft first when it isn't connected, then saves", async () => {
    exportActiveFloor.mockResolvedValue(built());
    saveToOneDrive
      .mockResolvedValueOnce({ error: "Connect Microsoft first.", code: "not_connected" })
      .mockResolvedValueOnce({ name: "Level 2 (annotated).pdf", webUrl: null });
    connectMicrosoft.mockResolvedValue({ ok: true });
    render(<SavePdfToOneDrive {...props} />);

    fireEvent.click(screen.getByRole("menuitem", { name: "Save PDF to OneDrive" }));

    expect(await screen.findByText(/Saved in OneDrive › Walkthru as/)).toBeTruthy();
    expect(connectMicrosoft).toHaveBeenCalledTimes(1);
    expect(saveToOneDrive).toHaveBeenCalledTimes(2);
  });

  it("saves nothing when the PDF could not be made, and shows why", async () => {
    exportActiveFloor.mockResolvedValue(null);
    pdfState = { status: "error", error: "The source PDF is too large to export safely." };
    render(<SavePdfToOneDrive {...props} />);

    fireEvent.click(screen.getByRole("menuitem", { name: "Save PDF to OneDrive" }));

    expect((await screen.findByRole("alert")).textContent).toBe("The source PDF is too large to export safely.");
    expect(saveToOneDrive).not.toHaveBeenCalled();
  });

  it("stays hidden without the OneDrive flag", () => {
    flagOn = false;
    render(<SavePdfToOneDrive {...props} />);
    expect(screen.queryByRole("menuitem")).toBeNull();
  });
});
