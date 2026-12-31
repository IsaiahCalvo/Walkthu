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
    expect(floorOpenFailure(named("ResponseException", { status: 503 }), false)).toBe("server");
    expect(floorOpenFailure(new TypeError("Failed to fetch"), false)).toBe("unreached");
    expect(floorOpenFailure(new TypeError("Load failed"), false)).toBe("unreached");
    // Firefox and Safari, when pdf.js's own reader did not load (KAL-1048).
    expect(floorOpenFailure(new Error('Setting up fake worker failed: "Importing a module script failed.".'), false)).toBe("unreached");
    expect(floorOpenFailure(new Error("Something else"), false)).toBe("broken");
    expect(floorOpenFailure(named("WebPageCame"), false)).toBe("blocked");
  });

  it("asks for a locked file's password once, not from every copy", async () => {
    const open = vi.fn(() => ({ promise: Promise.reject(named("PasswordException")), destroy: () => {} }));
    await expect(openFloorPdf({ signedUrl: "https://files/a", assetId: "a", storagePath: null, open, params: {} })).rejects.toThrow("PasswordException");
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("knows a web filter's page from a broken or a missing file", async () => {
    const page = (type: string) => vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { headers: { "content-type": type } })));
    for (const error of [named("InvalidPDFException"), named("ResponseException", { status: 403 })]) {
      const open = () => ({ promise: Promise.reject(error), destroy: () => {} });
      const params = { signedUrl: "https://files/a", assetId: "a", storagePath: null, open, params: {} };
      page("text/html; charset=utf-8");
      await expect(openFloorPdf(params)).rejects.toMatchObject({ name: "WebPageCame" });
      page("application/pdf");
      await expect(openFloorPdf(params)).rejects.toBe(error);
    }
    vi.unstubAllGlobals();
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
    fireEvent.change(screen.getByLabelText("Password for this PDF"), { target: { value: "test" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onRetry).toHaveBeenCalledWith("f", "test");
  });

  it("keeps a wrong password typed, with a red line until it is typed again", () => {
    const card = (why: "locked" | "wrong-password", busy = false) => (
      <PdfOpenFailure walkthroughId="w" failed={{ floorId: "f", name: "A.pdf", why }} corner={false} busy={busy} onRetry={vi.fn()} />
    );
    const view = render(card("locked"));
    const box = screen.getByLabelText("Password for this PDF") as HTMLInputElement;
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    view.rerender(card("locked", true));
    expect((screen.getByRole("button", { name: "Opening…" }) as HTMLButtonElement).disabled).toBe(true);
    view.rerender(card("wrong-password"));
    expect(box.value).toBe("nope");
    screen.getByText("That password isn’t right. Check it and try again.");
    fireEvent.change(box, { target: { value: "nope2" } });
    expect(screen.queryByText("That password isn’t right. Check it and try again.")).toBeNull();
  });
});
