import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { pdfjsFontOptions, pdfWorkerUrl } from "./pdfjs-assets";

it("ships PDF.js CID maps and standard fonts on the configured paths", () => {
  const require = createRequire(import.meta.url);
  const pdfjs = dirname(require.resolve("pdfjs-dist/package.json"));
  expect(pdfjsFontOptions.cMapPacked).toBe(true);
  for (const path of [
    pdfjsFontOptions.cMapUrl + "Adobe-Japan1-0.bcmap",
    pdfjsFontOptions.standardFontDataUrl + "FoxitSerif.pfb",
  ]) {
    expect(readFileSync(join(__dirname, "../../public", path)))
      .toEqual(readFileSync(join(pdfjs, path)));
  }
  expect(pdfWorkerUrl).toContain("pdf.worker.min.mjs");
});
