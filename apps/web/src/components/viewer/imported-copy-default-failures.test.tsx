// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { PDFDocument, PDFName } from 'pdf-lib';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PersistedImportedPdfAnnotationEdit } from '@/lib/imported-pdf-annotation-edit-contract';
import { ImportedPdfAnnotationEditProvider } from './pdf-imported-annotation-overlay-edit-context';
import type { SurveyPdfCacheDocument } from './survey-pdf-page-adapter';
import { usePdfImportedAnnotations, type PdfAnnotationPage } from './use-pdf-imported-annotations';
import { originalImportedStyles } from './imported-original-style-cache';

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock('react-pdf', () => ({ pdfjs: { getDocument } }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

const walkthroughId = '11111111-1111-4111-8111-111111111111';
const floorId = '22222222-2222-4222-8222-222222222222';
const assetId = '33333333-3333-4333-8333-333333333333';
const sourceAssetId = '44444444-4444-4444-8444-444444444444';
const healthyAsset = '55555555-5555-4555-8555-555555555555';
const failedAsset = '66666666-6666-4666-8666-666666666666';

async function source(opacity: number) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([100, 80]);
  const ref = pdf.context.register(pdf.context.obj({ Type: 'Annot', Subtype: 'FreeText', Rect: [10, 10, 30, 30], CA: opacity }));
  page.node.set(PDFName.of('Annots'), pdf.context.obj([ref]));
  return { bytes: await pdf.save(), id: `${ref.objectNumber}R` };
}

type ScopedEdit = PersistedImportedPdfAnnotationEdit & { walkthroughId: string; floorId: string; assetId: string; sourceAssetId: string; pageIndex: number };
function copy(id: string, originAsset: string, sourceId: string): ScopedEdit {
  return {
    walkthroughId, floorId, assetId, sourceAssetId, pageIndex: 0,
    sourceId: `copy:${id}`, copySourceId: sourceId,
    copyOrigin: {
      walkthroughId, floorId, assetId: originAsset, sourceAssetId, sourcePageIndex: 0,
      annotation: { id: sourceId, subtype: 'FreeText', label: 'Source', contents: 'Original AP', left: 10, top: 10, width: 20, height: 20, rotation: 0, originalRect: [10, 10, 30, 30], metadata: { hasAppearance: true } },
    },
    box: { leftPct: .4, topPct: .25, widthPct: .2, heightPct: .25 },
    style: { opacity: .3, color: '#ff0000', order: 1024 },
    rotationDeg: 90, hidden: false, revision: 7, updatedAt: '2026-10-25T00:00:00Z',
  };
}

function harness(edits: ScopedEdit[], cacheDocument?: SurveyPdfCacheDocument) {
  const pdfPage: PdfAnnotationPage = {
    getAnnotations: async () => [{ id: 'ordinary', subtype: 'Square', rect: [1, 2, 11, 12] }],
    getViewport: () => ({ width: 100, height: 80, convertToViewportRectangle: rect => rect, convertToViewportPoint: (x, y) => [x, y] }),
    getOperatorList: async () => ({ fnArray: [], argsArray: [] }),
    render: vi.fn(),
  };
  const wrapper = ({ children }: { children: ReactNode }) => <ImportedPdfAnnotationEditProvider walkthroughId={walkthroughId} floors={[{ id: floorId, active_asset_id: assetId, floor_assets: [{ id: assetId, source_asset_id: sourceAssetId }] }]} editsByAssetPage={{ [`${assetId}:0`]: edits }}>{children}</ImportedPdfAnnotationEditProvider>;
  const hook = renderHook(({ document = cacheDocument }: { document?: SurveyPdfCacheDocument }) => usePdfImportedAnnotations({ cacheDocument: document, floorId, pageIndex: 0, pageKey: `${floorId}:0`, viewportScale: 1 }), { wrapper, initialProps: { document: cacheDocument } });
  return { hook, pdfPage };
}

it.each(['source lookup', 'getData rejection', 'parse failure'])('retains a whole initial page through %s and retries the failed default', async failure => {
  const healthy = await source(.6), failed = await source(.8);
  let recovered = false;
  const healthyDocument = { getPage: vi.fn(), getData: vi.fn(async () => healthy.bytes), destroy: vi.fn() };
  const failedDocument = { getPage: vi.fn(), destroy: vi.fn(), getData: vi.fn(async () => {
    if (!recovered && failure === 'getData rejection') throw new Error('source bytes unavailable');
    return !recovered && failure === 'parse failure' ? new Uint8Array([0, 1, 2]) : failed.bytes;
  }) };
  getDocument.mockImplementation(({ url }: { url: string }) => ({ promise: url.includes(healthyAsset) ? Promise.resolve(healthyDocument) : !recovered && failure === 'source lookup' ? Promise.reject(new Error('source unavailable')) : Promise.resolve(failedDocument) }));
  const good = copy('77777777-7777-4777-8777-777777777777', healthyAsset, healthy.id);
  const bad = copy('88888888-8888-4888-8888-888888888888', failedAsset, failed.id);
  const { hook, pdfPage } = harness([good, bad]);
  await act(() => hook.result.current.loadAnnotations(pdfPage));
  expect(hook.result.current.annotations.map(mark => mark.id)).toEqual(['ordinary', good.sourceId, bad.sourceId]);
  expect(hook.result.current.annotations[1]).toMatchObject({ sourceOpacity: .6, style: good.style, left: 40, top: 20, width: 20, height: 20, rotation: 90, editRevision: 7 });
  expect(hook.result.current.annotations[2]).toMatchObject({ style: bad.style, left: 40, top: 20, width: 20, height: 20, rotation: 90, editRevision: 7 });
  expect(hook.result.current.annotations[2]!.sourceOpacity).toBeUndefined();
  act(() => hook.result.current.setAnnotations(current => current.map(mark => mark.id === bad.sourceId ? { ...mark, left: 65, top: 35, style: { color: '#0000ff', opacity: .2 } } : mark)));
  recovered = true;
  await act(() => hook.result.current.loadAnnotations(pdfPage));
  expect(hook.result.current.annotations[2]).toMatchObject({ sourceOpacity: .8, style: { color: '#0000ff', opacity: .2 }, left: 65, top: 35, rotation: 90 });
  expect(healthyDocument.getData).toHaveBeenCalledTimes(1);
});

it.each(['getData rejection', 'parse failure'])('does not retain a rejected original-style cache after %s', async failure => {
  const valid = await source(.6);
  const document = { getPage: vi.fn(), getData: vi.fn().mockImplementationOnce(async () => { if (failure === 'getData rejection') throw new Error('no bytes'); return new Uint8Array([0]); }).mockResolvedValue(valid.bytes) };
  await expect(originalImportedStyles(document)).rejects.toThrow();
  expect((await originalImportedStyles(document)).get(`0:${valid.id}`)?.opacity).toBe(.6);
});

it('uses a replacement source document and ignores the old pending defaults', async () => {
  const oldSource = await source(.6), replacement = await source(.8);
  let resolveOld!: (bytes: Uint8Array) => void;
  const oldDocument = { getPage: vi.fn(), getData: () => new Promise<Uint8Array>(resolve => { resolveOld = resolve; }) };
  const newDocument = { getPage: vi.fn(), getData: async () => replacement.bytes };
  const mark = copy('77777777-7777-4777-8777-777777777777', assetId, oldSource.id);
  const { hook, pdfPage } = harness([mark], oldDocument);
  let pending!: Promise<unknown>;
  await act(async () => { pending = hook.result.current.loadAnnotations(pdfPage); await Promise.resolve(); });
  hook.rerender({ document: newDocument });
  await act(async () => {
    const latest = hook.result.current.loadAnnotations(pdfPage);
    resolveOld(oldSource.bytes);
    await Promise.all([pending, latest]);
  });
  expect(hook.result.current.annotations.find(mark => mark.copyOrigin)?.sourceOpacity).toBe(.8);
});

it('does not publish pending defaults after disposal', async () => {
  const valid = await source(.6);
  let resolveBytes!: (bytes: Uint8Array) => void;
  const document = { getPage: vi.fn(), getData: () => new Promise<Uint8Array>(resolve => { resolveBytes = resolve; }) };
  const { hook, pdfPage } = harness([copy('77777777-7777-4777-8777-777777777777', assetId, valid.id)], document);
  let pending!: Promise<unknown>;
  await act(async () => { pending = hook.result.current.loadAnnotations(pdfPage); await Promise.resolve(); });
  hook.unmount();
  await act(async () => { resolveBytes(valid.bytes); await pending; });
  expect(hook.result.current.annotations).toEqual([]);
});

it('does not publish a late default from a replaced source before another load', async () => {
  const valid = await source(.6);
  let resolveBytes!: (bytes: Uint8Array) => void;
  const document = { getPage: vi.fn(), getData: () => new Promise<Uint8Array>(resolve => { resolveBytes = resolve; }) };
  const { hook, pdfPage } = harness([copy('77777777-7777-4777-8777-777777777777', assetId, valid.id)], document);
  let pending!: Promise<unknown>;
  await act(async () => { pending = hook.result.current.loadAnnotations(pdfPage); await Promise.resolve(); });
  hook.rerender({ document: { getPage: vi.fn(), getData: async () => valid.bytes } });
  await act(async () => { resolveBytes(valid.bytes); await pending; });
  expect(hook.result.current.annotations).toEqual([]);
});

it('keeps newer local copy geometry and styles while source defaults resolve', async () => {
  const valid = await source(.6);
  let resolveBytes!: (bytes: Uint8Array) => void;
  getDocument.mockReturnValue({ promise: Promise.resolve({ getPage: vi.fn(), destroy: vi.fn(), getData: () => new Promise<Uint8Array>(resolve => { resolveBytes = resolve; }) }) });
  const saved = copy('77777777-7777-4777-8777-777777777777', healthyAsset, valid.id);
  const { hook, pdfPage } = harness([saved]);
  let pending!: Promise<unknown>;
  await act(async () => { pending = hook.result.current.loadAnnotations(pdfPage); await Promise.resolve(); });
  act(() => hook.result.current.setAnnotations([{ ...saved.copyOrigin!.annotation, id: saved.sourceId, copyOrigin: saved.copyOrigin, left: 65, top: 35, style: { color: '#0000ff', opacity: .2 } }]));
  await act(async () => { resolveBytes(valid.bytes); await pending; });
  expect(hook.result.current.annotations).toHaveLength(1);
  expect(hook.result.current.annotations[0]).toMatchObject({ sourceOpacity: .6, left: 65, top: 35, style: { color: '#0000ff', opacity: .2 } });
});
