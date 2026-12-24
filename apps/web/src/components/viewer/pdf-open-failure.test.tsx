// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetPdfPassword, pdfPasswordFor, rememberPdfPassword } from "@/lib/pdf-passwords";
import { PdfOpenFailure } from "./pdf-open-failure";
import { PhoneWalkFrameProvider } from "./phone-walk-frame";
import { floorOpenFailure } from "./survey-engine/use-sheet-document";
import { openFloorPdf } from "./survey-engine/pdf-source";

afterEach(cleanup);
const named = (name: string, extra = {}) => Object.assign(new Error(name), { name, ...extra });

describe("a PDF that does not open (KAL-1001)", () => {
  it("knows a broken file from a locked one", () => {
    expect(floorOpenFailure(named("InvalidPDFException"), false)).toBe("broken");
    expect(floorOpenFailure(named("PasswordException"), false)).toBe("locked");
    expect(floorOpenFailure(named("PasswordException"), true)).toBe("wrong-password");
    expect(floorOpenFailure(named("ResponseException", { status: 404 }), false)).toBe("missing");
  });

  it("asks for a locked file's password once, not from every copy", async () => {
    const open = vi.fn(() => ({ promise: Promise.reject(named("PasswordException")), destroy: () => {} }));
    await expect(openFloorPdf({ signedUrl: "https://files/a", assetId: "a", storagePath: null, open, params: {} })).rejects.toThrow("PasswordException");
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("keeps the password for this visit only", () => {
    rememberPdfPassword("a", "test");
    expect(pdfPasswordFor("a")).toBe("test");
    forgetPdfPassword("a");
    expect(pdfPasswordFor("a")).toBeUndefined();
  });

  it("says a broken file could not open, with Try again and Back to documents", () => {
    const onRetry = vi.fn();
    const onCloseWalk = vi.fn();
    render(
      <PhoneWalkFrameProvider value={{ onBack: vi.fn(), onCloseWalk, onRename: vi.fn(), user: null }}>
        <PdfOpenFailure walkthroughId="w" failed={{ floorId: "f", name: "Bad.pdf", why: "broken" }} corner={false} onRetry={onRetry} />
      </PhoneWalkFrameProvider>,
    );
    screen.getByText("Couldn’t open this PDF");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledWith("f", undefined);
    fireEvent.click(screen.getByRole("button", { name: "Back to documents" }));
    expect(onCloseWalk).toHaveBeenCalledWith("w");
  });

  it("opens a locked file with the password typed", () => {
    const onRetry = vi.fn();
    render(<PdfOpenFailure walkthroughId="w" failed={{ floorId: "f", name: "A", why: "locked" }} corner={false} onRetry={onRetry} />);
    expect((screen.getByRole("button", { name: "Open" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("PDF password"), { target: { value: "test" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onRetry).toHaveBeenCalledWith("f", "test");
  });
});
