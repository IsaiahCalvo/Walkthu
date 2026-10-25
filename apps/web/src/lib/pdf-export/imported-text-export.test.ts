import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFString, decodePDFRawStream } from 'pdf-lib';
import { bakeAnnotationsIntoPdf } from './bake-annotations';
import type { ConfirmedImportedPdfAnnotationEdit } from './imported-edit-snapshot';
afterEach(() => vi.unstubAllGlobals());
it('preloads the original Unicode Contents for a format-only imported edit and rotates its generated AP', async () => {
  const realFetch = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    return url.protocol === 'file:' ? new Response(await readFile(url)) : realFetch(input, init);
  });
  const doc = await PDFDocument.create(), page = doc.addPage([300, 400]);
  const originalText = 'Roof 屋 ✓ Δ Ж';
  const ap = doc.context.register(doc.context.flateStream('BT /F1 12 Tf (original) Tj ET', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 180, 80], Resources: { Font: { F1: { Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' } } } }));
  const ref = doc.context.register(doc.context.obj({ Subtype: 'FreeText', Rect: [20, 20, 200, 100], DA: PDFString.of('/F1 12 Tf 0 0 0 rg'), Contents: PDFHexString.fromText(originalText), AP: { N: ap } }));
  page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
  const bytes = await bakeAnnotationsIntoPdf(await doc.save(), {}, { importedEdits: [{ sourceId: `${ref.objectNumber}R`, pageIndex: 0, box: { leftPct: .1, topPct: .1, widthPct: .6, heightPct: .2 }, style: { text: { bold: true, fontSizePx: 20 } }, rotationDeg: 90, hidden: false, revision: 1, updatedAt: '2026-10-25T00:00:00Z' } as ConfirmedImportedPdfAnnotationEdit] });
  const reopened = await PDFDocument.load(bytes as Uint8Array), annotation = reopened.context.lookup(ref) as PDFDict;
  expect((annotation.lookup(PDFName.of('Contents')) as PDFHexString).decodeText()).toBe(originalText);
  const normal = (annotation.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFRawStream;
  const resources = normal.dict.lookup(PDFName.of('Resources')) as PDFDict;
  expect((resources.lookup(PDFName.of('Font')) as PDFDict).keys().length).toBeGreaterThan(1);
  const bounds = (normal.dict.lookup(PDFName.of('BBox')) as PDFArray).asArray().map(n => (n as PDFNumber).asNumber());
  expect(bounds[2]! - bounds[0]!).toBeCloseTo(80);
  expect(bounds[3]! - bounds[1]!).toBeCloseTo(180);
  const content = Buffer.from(decodePDFRawStream(normal).decode()).toString();
  expect(content).toContain('15 Tf'); expect(content).not.toMatch(/NaN|Infinity/);
});
