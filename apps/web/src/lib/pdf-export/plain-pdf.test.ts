// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PdfEngine, PdfiumNative } from "@embedpdf/engines/pdfium";
import { init } from "@embedpdf/pdfium";
import { PDFDocument } from "pdf-lib";
import { expect, it, vi } from "vitest";
import { ownerLockedPdf } from "@/test/owner-locked-pdf";
import { bakeAnnotationsIntoPdf } from "./bake-annotations";
import { plainPdf } from "./plain-pdf";

const createEngine = async () => {
  const wasm = readFileSync(createRequire(import.meta.url).resolve("@embedpdf/pdfium/pdfium.wasm"));
  const pdfium = await init({ wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength) as ArrayBuffer });
  return new PdfEngine(new PdfiumNative(pdfium, { fontFallback: undefined }), {
    imageConverter: async () => { throw new Error("no pictures"); },
  }) as never;
};

it("unlocks a drawing its maker locked against changes, so marks can be written in", async () => {
  await expect(bakeAnnotationsIntoPdf(ownerLockedPdf(), {})).rejects.toThrow(/locked/i);
  const plain = await plainPdf(ownerLockedPdf(), undefined, createEngine);
  const baked = await bakeAnnotationsIntoPdf(plain, {}) as Uint8Array;
  expect((await PDFDocument.load(baked)).getPage(0).getSize()).toEqual({ width: 400, height: 300 });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: baked.slice(), verbosity: 0 }).promise;
  const { items } = await (await doc.getPage(1)).getTextContent();
  expect(items.map((item) => ("str" in item ? item.str : "")).join("")).toBe("LOBBY");
});

it("leaves a PDF with no lock as it is and never loads the engine for it", async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  const bytes = await doc.save();
  const engine = vi.fn();
  expect(await plainPdf(bytes, undefined, engine)).toBe(bytes);
  expect(engine).not.toHaveBeenCalled();
});
