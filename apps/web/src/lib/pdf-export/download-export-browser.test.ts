// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { printPdfBlob, triggerBrowserDownload } from "./download-export";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("triggerBrowserDownload", () => {
  it("removes its anchor and revokes the object URL after the click", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const revoke = triggerBrowserDownload(new Blob(["pdf"]), "x.pdf");
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download="x.pdf"]')).toBeNull();
    vi.runAllTimers();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
    revoke();
    expect(revokeObjectURL).toHaveBeenCalledTimes(1);
  });
});

describe("printPdfBlob", () => {
  it("prints the PDF from a hidden frame and removes it later", () => {
    vi.useFakeTimers();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:print");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(window, "focus").mockImplementation(() => {});
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    printPdfBlob(new Blob(["pdf"], { type: "application/pdf" }));
    const frame = document.querySelector<HTMLIFrameElement>('iframe[src="blob:print"]');
    expect(frame).not.toBeNull();
    const print = vi.fn();
    Object.defineProperty(frame!, "contentWindow", {
      value: { focus: () => frame!.focus(), print },
      configurable: true,
    });
    frame!.onload?.(new Event("load"));
    expect(print).toHaveBeenCalledTimes(1);
    // Or every shortcut is dead after printing.
    expect(document.activeElement).toBe(button);
    button.remove();
    vi.runAllTimers();
    expect(document.querySelector('iframe[src="blob:print"]')).toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:print");
  });

  it("opens the PDF in a new tab in Safari on a Mac", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:safari");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
    );
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    printPdfBlob(new Blob(["pdf"], { type: "application/pdf" }));
    expect(open).toHaveBeenCalledWith("blob:safari", "_blank", "noopener");
  });

  it("opens the PDF in a new tab on an iPhone or iPad", () => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:ios");
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    );
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    printPdfBlob(new Blob(["pdf"], { type: "application/pdf" }));
    expect(open).toHaveBeenCalledWith("blob:ios", "_blank", "noopener");
    expect(document.querySelector("iframe")).toBeNull();
  });
});
