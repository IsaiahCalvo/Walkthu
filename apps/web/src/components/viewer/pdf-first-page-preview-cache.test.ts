// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { writePdfFirstPagePreview } from "./pdf-first-page-preview-cache";

describe("PDF first-page preview cache", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("stores a bounded JPEG from the real rendered first-page canvas", async () => {
    const put = vi.fn(async () => undefined);
    const keys = vi.fn(async () => [] as Request[]);
    vi.stubGlobal("caches", {
      open: vi.fn(async () => ({ put, keys, delete: vi.fn() })),
    });
    vi.stubGlobal(
      "Response",
      class {
        headers: Headers;

        constructor(_body: BodyInit | null, init?: ResponseInit) {
          this.headers = new Headers(init?.headers);
        }
      },
    );
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(
      (callback) => callback(new Blob(["jpeg-preview"], { type: "image/jpeg" })),
    );
    const source = document.createElement("canvas");
    source.width = 1_600;
    source.height = 2_000;

    await writePdfFirstPagePreview("asset/first-page", source, {
      width: 800,
      height: 1_000,
    });

    expect(put).toHaveBeenCalledOnce();
    const [request, response] = put.mock.calls[0] as unknown as [
      Request,
      Response,
    ];
    expect(request.url).toContain("asset%2Ffirst-page");
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("x-walkthrough-pdf-preview-width")).toBe("800");
    expect(response.headers.get("x-walkthrough-pdf-preview-height")).toBe(
      "1000",
    );
    expect(
      response.headers.get("x-walkthrough-pdf-preview-created-at"),
    ).toBeTruthy();
    expect(drawImage).toHaveBeenCalledWith(source, 0, 0, 1_024, 1_280);
  });
});
