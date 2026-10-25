// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useImportedTextAppearances } from './use-imported-text-appearances';
import type { PdfImportedAnnotation } from './pdf-imported-annotations';
import type { SurveyPdfCacheDocument } from './survey-pdf-page-adapter';
const {render,load}=vi.hoisted(()=>({render:vi.fn(),load:vi.fn()}));
vi.mock('./imported-free-text-raster',()=>({renderEditedFreeText:render}));
vi.mock('./imported-text-renderer-loader',()=>({loadImportedTextRenderer:load}));
const document = {} as SurveyPdfCacheDocument;
const sourceDocument = vi.fn(async () => document);
const annotation = (id = '15R'): PdfImportedAnnotation => ({ id, subtype: 'FreeText', left: 0, top: 0, width: 100, height: 40, rotation: 0, label: 'Text', originalRect: [0, 0, 100, 40], metadata: {}, contents: 'Text', style: { text: { bold: true } }, editRevision: 1 } as PdfImportedAnnotation);
function appearance() { const canvas = window.document.createElement('canvas'); canvas.width = 200; canvas.height = 80; return { canvas, rasterScale: 2 }; }
afterEach(cleanup);
beforeEach(() => { render.mockReset();load.mockReset().mockResolvedValue({renderEditedFreeText:render}); sourceDocument.mockClear(); });
it('retains the same edited canvas across unrelated mark updates and releases it when hidden', async () => {
  const painted = appearance(); render.mockResolvedValue(painted);
  const { result, rerender, unmount } = renderHook(({ annotations, retain }) => useImportedTextAppearances(annotations, document, sourceDocument, retain), { initialProps: { annotations: [annotation()], retain: true } });
  await waitFor(() => expect(result.current.rendered.size).toBe(1));
  rerender({ annotations: [annotation(), { ...annotation('20R'), subtype: 'Square' }], retain: true });
  await act(async () => {});
  expect(render).toHaveBeenCalledTimes(1); expect(painted.canvas.width).toBe(200);
  rerender({ annotations: [annotation()], retain: false });
  expect(result.current.rendered.size).toBe(0); expect(painted.canvas.width).toBe(0);
  unmount();
});
it('isolates one failed appearance, retries on fresh input, and preserves the successful cache', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  render.mockRejectedValueOnce(new Error('Source unavailable')).mockResolvedValue(appearance());
  const { result, rerender } = renderHook(({ annotations }) => useImportedTextAppearances(annotations, document, sourceDocument, true), { initialProps: { annotations: [annotation(), annotation('16R')] } });
  await waitFor(() => expect(result.current.errors.has('15R')).toBe(true));
  expect(result.current.rendered.has('16R')).toBe(true);
  rerender({ annotations: [annotation(), annotation('16R')] });
  await waitFor(() => expect(result.current.rendered.has('15R')).toBe(true));
  expect(result.current.errors.size).toBe(0); expect(render).toHaveBeenCalledTimes(3);
  vi.restoreAllMocks();
});
it('aborts obsolete work and disposes a late canvas without publishing it', async () => {
  let resolve!: (value: ReturnType<typeof appearance>) => void;
  render.mockImplementation(() => new Promise(r => { resolve = r; }));
  const { result, rerender } = renderHook(({ retain }) => useImportedTextAppearances([annotation()], document, sourceDocument, retain), { initialProps: { retain: true } });
  await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
  const signal = render.mock.calls[0]![2] as AbortSignal;
  rerender({ retain: false }); expect(signal.aborted).toBe(true);
  const late = appearance(); await act(async () => resolve(late));
  expect(result.current.rendered.size).toBe(0); expect(late.canvas.width).toBe(0);
});

it('reports failed lazy chunks for affected marks and retries without dropping good previews',async()=>{
 vi.spyOn(console,'warn').mockImplementation(()=>{});load.mockRejectedValueOnce(new Error('Chunk unavailable'));render.mockResolvedValue(appearance());
 const {result,rerender}=renderHook(({annotations})=>useImportedTextAppearances(annotations,document,sourceDocument,true),{initialProps:{annotations:[annotation()]}});
 await waitFor(()=>expect(result.current.errors.has('15R')).toBe(true));expect(result.current.rendered.size).toBe(0);
 rerender({annotations:[annotation()]});await waitFor(()=>expect(result.current.rendered.has('15R')).toBe(true));expect(result.current.errors.size).toBe(0);expect(load).toHaveBeenCalledTimes(2);vi.restoreAllMocks();
});

it('does not load the PDF renderer before a text paint edit exists',async()=>{const mark=annotation();mark.style=undefined;renderHook(()=>useImportedTextAppearances([mark],document,sourceDocument,true));await act(async()=>{});expect(load).not.toHaveBeenCalled();});
