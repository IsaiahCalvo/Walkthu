// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { triggerBrowserDownload } from "./download-export";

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
