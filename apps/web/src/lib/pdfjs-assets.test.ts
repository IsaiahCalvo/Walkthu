import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { pdfjsFontOptions, pdfWorkerUrl } from "./pdfjs-assets";

it("ships PDF.js CID maps, standard fonts and the JPEG 2000 reader on the configured paths", () => {
  const require = createRequire(import.meta.url);
  const pdfjs = dirname(require.resolve("pdfjs-dist-v5/package.json"));
  expect(pdfjsFontOptions.cMapPacked).toBe(true);
  for (const path of [
    pdfjsFontOptions.cMapUrl + "Adobe-Japan1-0.bcmap",
    pdfjsFontOptions.standardFontDataUrl + "FoxitSerif.pfb",
    pdfjsFontOptions.wasmUrl + "openjpeg.wasm",
  ]) {
    expect(readFileSync(join(__dirname, "../../public", path)))
      .toEqual(readFileSync(join(pdfjs, path)));
  }
  expect(pdfWorkerUrl).toContain("pdf.worker.min.mjs");
});

it("pairs react-pdf with the pdf.js its worker comes from, and the engine with 6.4", () => {
  const require = createRequire(import.meta.url);
  const version = (name: string, from?: string) =>
    (JSON.parse(readFileSync(require.resolve(`${name}/package.json`, from ? { paths: [from] } : undefined), "utf8")) as {
      version: string;
    }).version;
  const reactPdf = dirname(require.resolve("react-pdf/package.json"));
  // react-pdf throws "API version does not match Worker version" on a mismatch.
  expect(version("pdfjs-dist-v5")).toBe(version("pdfjs-dist", reactPdf));
  // Survey's page engine (vendor/survey-viewer) is written for pdf.js 6.4.
  expect(version("pdfjs-dist")).toBe("6.4.299");
});
