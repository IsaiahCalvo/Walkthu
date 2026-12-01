import { describe, expect, it, vi } from "vitest";
import { PdfExportError } from "@/lib/pdf-export/errors";
import {
  createDownloadExportLoader,
  resolveDownloadExportRetryBaseUrl,
} from "./use-pdf-export";

const fakeModule = {
  exportAndDownloadPdf: vi.fn(),
  exportAndPrintPdf: vi.fn(),
  buildAnnotatedPdfBlob: vi.fn(),
} as unknown as typeof import("@/lib/pdf-export/download-export");

describe("resolveDownloadExportRetryBaseUrl", () => {
  it("resolves a compiled relative import specifier against import.meta.url (including Rolldown backticks)", () => {
    const url = resolveDownloadExportRetryBaseUrl(
      new TypeError("Importing a module script failed."),
      "async function Vl(){return await S(()=>import(`./download-export-abc123.js`),__vite__mapDeps([0]))}",
      "https://walkthru.example/assets/viewer-xyz.js",
    );
    expect(url).toBe("https://walkthru.example/assets/download-export-abc123.js");
  });

  it("falls back to the Chromium error URL when specifier source is unavailable", () => {
    const url = resolveDownloadExportRetryBaseUrl(
      new TypeError(
        "Failed to fetch dynamically imported module: https://walkthru.example/assets/download-export-abc123.js",
      ),
      "function mock() {}",
      "https://walkthru.example/assets/viewer-xyz.js",
    );
    expect(url).toBe("https://walkthru.example/assets/download-export-abc123.js");
  });

  it("ignores cross-origin URLs in error messages", () => {
    const url = resolveDownloadExportRetryBaseUrl(
      new TypeError(
        "Failed to fetch dynamically imported module: https://evil.example/assets/download-export-abc123.js",
      ),
      "function mock() {}",
      "https://walkthru.example/assets/viewer-xyz.js",
    );
    expect(url).toBeNull();
  });
});

describe("createDownloadExportLoader", () => {
  it("retries a failed module load with a cache-busting query string and caches the result", async () => {
    const importBase = vi.fn(async () => {
      throw new TypeError(
        "Failed to fetch dynamically imported module: https://walkthru.example/assets/download-export-abc123.js",
      );
    });
    const importUrl = vi.fn(async () => fakeModule);
    const load = createDownloadExportLoader({
      importBase,
      importUrl,
      baseUrl: "https://walkthru.example/assets/viewer-xyz.js",
      retryDelayMs: 0,
    });

    const signal = new AbortController().signal;
    const loaded = await load(signal);

    expect(loaded).toBe(fakeModule);
    expect(importBase).toHaveBeenCalledTimes(1);
    expect(importUrl).toHaveBeenCalledWith(
      "https://walkthru.example/assets/download-export-abc123.js?retry=1",
    );

    // Subsequent calls reuse the loaded module without hitting the failed base URL again.
    const second = await load(signal);
    expect(second).toBe(fakeModule);
    expect(importBase).toHaveBeenCalledTimes(1);
    expect(importUrl).toHaveBeenCalledTimes(1);
  });

  it("uses fresh retry URLs on a later export click after both attempts fail once", async () => {
    const importBase = vi.fn(async () => {
      throw new TypeError(
        "Failed to fetch dynamically imported module: https://walkthru.example/assets/download-export-abc123.js",
      );
    });
    const importUrl = vi
      .fn<(_url: string) => Promise<typeof fakeModule>>()
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(fakeModule);
    const load = createDownloadExportLoader({
      importBase,
      importUrl,
      baseUrl: "https://walkthru.example/assets/viewer-xyz.js",
      retryDelayMs: 0,
    });

    const signal = new AbortController().signal;
    await expect(load(signal)).rejects.toThrow(PdfExportError);
    expect(importUrl).toHaveBeenNthCalledWith(
      1,
      "https://walkthru.example/assets/download-export-abc123.js?retry=1",
    );

    const recovered = await load(signal);
    expect(recovered).toBe(fakeModule);
    expect(importBase).toHaveBeenCalledTimes(1);
    expect(importUrl).toHaveBeenNthCalledWith(
      2,
      "https://walkthru.example/assets/download-export-abc123.js?retry=2",
    );
  });

  it("aborts cleanly during the retry delay", async () => {
    const controller = new AbortController();
    const importBase = vi.fn(async () => {
      setTimeout(() => controller.abort(), 5);
      throw new TypeError(
        "Failed to fetch dynamically imported module: https://walkthru.example/assets/download-export-abc123.js",
      );
    });
    const importUrl = vi.fn(async () => fakeModule);
    const load = createDownloadExportLoader({
      importBase,
      importUrl,
      baseUrl: "https://walkthru.example/assets/viewer-xyz.js",
      retryDelayMs: 500,
    });

    await expect(load(controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(importUrl).not.toHaveBeenCalled();
  });
});
