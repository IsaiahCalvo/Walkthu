import {loadImportedTextRenderer} from './imported-text-renderer-loader';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PdfImportedAnnotation } from './pdf-imported-annotations';
import type { PdfImportedAnnotationAppearance } from './pdf-imported-annotation-rendering';
import type { SurveyPdfCacheDocument } from './survey-pdf-page-adapter';
import { importedPdfPaintOverrides } from '@/lib/imported-pdf-paint-overrides';

type RenderedText = { key: string; appearance: PdfImportedAnnotationAppearance };
const EMPTY_RENDERED = new Map<string, RenderedText>();
const EMPTY_ERRORS = new Set<string>();

function disposeCanvas(canvas: HTMLCanvasElement) { canvas.width = 0; canvas.height = 0; }

export function importedTextAppearanceKey(annotation: PdfImportedAnnotation) {
  return JSON.stringify([annotation.id, annotation.copyOrigin?.assetId, annotation.sourcePageIndex, annotation.editRevision, annotation.width, annotation.height, annotation.style]);
}

export function hasImportedTextPaint(annotation: PdfImportedAnnotation) {
  if (annotation.subtype.toLowerCase() !== 'freetext') return false;
  const overrides = importedPdfPaintOverrides(annotation.style, annotation.sourceOpacity ?? (annotation.copyOrigin ? null : 1));
  return Object.keys(overrides).some(key => key !== 'locked' && key !== 'order');
}

export function useImportedTextAppearances(
  annotations: PdfImportedAnnotation[],
  document: SurveyPdfCacheDocument | null | undefined,
  sourceDocument: (origin: NonNullable<PdfImportedAnnotation['copyOrigin']>) => Promise<SurveyPdfCacheDocument>,
  retain: boolean,
) {
  const edits = useMemo(() => annotations.filter(a => !a.hidden && hasImportedTextPaint(a)), [annotations]);
  const cache = useRef(new Map<string, RenderedText>());
  const [result, setResult] = useState<{
    document: typeof document;
    rendered: Map<string, RenderedText>;
    errors: ReadonlySet<string>;
  }>({ document, rendered: EMPTY_RENDERED, errors: EMPTY_ERRORS });

  // Dispose only when the source changes or the viewer releases its canvases.
  // An unrelated mark update must not zero the canvas currently on screen.
  useEffect(() => {
    const owned = cache.current;
    return () => {
      for (const { appearance } of owned.values()) {
        disposeCanvas(appearance.canvas);
      }
      owned.clear();
    };
  }, [document, retain]);

  useEffect(() => {
    if (!retain) return;
    const controller = new AbortController();
    const owned = cache.current;
    const desired = new Map(edits.map(annotation => [annotation.id, importedTextAppearanceKey(annotation)]));
    for (const [id, entry] of owned) {
      if (desired.get(id) !== entry.key) {
        disposeCanvas(entry.appearance.canvas);
        owned.delete(id);
      }
    }
    void (async () => {
      if(!edits.length){setResult(previous=>previous.document===document&&previous.rendered.size===0&&previous.errors.size===0?previous:{document,rendered:EMPTY_RENDERED,errors:EMPTY_ERRORS});return;}
      const { renderEditedFreeText } = await loadImportedTextRenderer();
      const failed = new Set<string>();
      let pixels = 0;
      for (const annotation of edits) {
        if (controller.signal.aborted) return;
        const key = importedTextAppearanceKey(annotation);
        try {
          const existing=owned.get(annotation.id);
          const estimated = existing?existing.appearance.canvas.width*existing.appearance.canvas.height:Math.min(2_000_000, annotation.width * annotation.height * 4);
          if (pixels + estimated > 16_000_000) throw new Error('Text appearance pixel budget reached.');
          pixels += estimated;
          if (owned.get(annotation.id)?.key === key) continue;
          const source = annotation.copyOrigin ? await sourceDocument(annotation.copyOrigin) : document;
          if (!source) throw new Error('The source PDF is unavailable.');
          const appearance = await renderEditedFreeText(source, annotation, controller.signal);
          if (controller.signal.aborted) {
            appearance.canvas.width = 0;
            appearance.canvas.height = 0;
            return;
          }
          pixels+=appearance.canvas.width*appearance.canvas.height-estimated;
          if(pixels>16_000_000){disposeCanvas(appearance.canvas);throw new Error('Text appearance pixel budget reached.');}
          owned.set(annotation.id, { key, appearance: { ...appearance, editKey: key } });
          setResult({ document, rendered: new Map(owned), errors: new Set(failed) });
        } catch (error) {
          if (controller.signal.aborted) return;
          failed.add(annotation.id);
          console.warn('[pdf:edited-text-appearance-failed]', { annotationId: annotation.id, error });
        }
      }
      if (!controller.signal.aborted) setResult({ document, rendered: new Map(owned), errors: failed });
    })().catch(error => {
      if(controller.signal.aborted)return;
      const failed=new Set(edits.filter(annotation=>!owned.has(annotation.id)).map(annotation=>annotation.id));
      console.warn('[pdf:edited-text-renderer-load-failed]',{error});
      setResult({document,rendered:new Map(owned),errors:failed});
    });
    return () => controller.abort();
  }, [edits, document, sourceDocument, retain]);
  return retain && result.document === document
    ? result
    : { rendered: EMPTY_RENDERED, errors: EMPTY_ERRORS };
}
