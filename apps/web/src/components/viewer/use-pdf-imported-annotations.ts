import {readImportedTextMarkup,importedMarkupKind,resolveImportedMarkupLink,type PdfMarkupTextContent} from './imported-text-markup';
import {useImportedTextAppearances,importedTextAppearanceKey,hasImportedTextPaint} from "./use-imported-text-appearances";
import {originalImportedDocument,withImportedCopyDefaults} from "./imported-original-style-cache";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  mapPdfAnnotation,
  type PdfAnnotationViewportSource,
  type PdfImportedAnnotation,
  type RawPdfAnnotation,
} from "./pdf-imported-annotations";
import {
  isControlledImportedPdfAnnotation,
  renderImportedPdfAnnotationAppearances,
  type PdfAnnotationAppearancePage,
  type PdfImportedAnnotationAppearance,
} from "./pdf-imported-annotation-rendering";
import { applyImportedPdfAnnotationEdits } from "./pdf-imported-annotation-edits";
import { useImportedPdfAnnotationEditPageScope } from "./pdf-imported-annotation-overlay-edit-context";

export type PdfAnnotationPage = PdfAnnotationViewportSource &
  PdfAnnotationAppearancePage & {
  getTextContent?:()=>Promise<PdfMarkupTextContent>;
  getAnnotations: (params?: { intent?: string }) => Promise<RawPdfAnnotation[]>;
};

type PdfAnnotationMetadataLoad = {
  mapped: PdfImportedAnnotation[];
  pageSize: { width: number; height: number } | null;
  total: number;
};

export function usePdfImportedAnnotations({
  cacheDocument,
  floorId,
  pageIndex,sourcePageIndex=pageIndex,
  pageKey,
  viewportScale,
  retainAnnotationAppearances = true,
  debugLogs = false,
}: {
  cacheDocument?:import("./survey-pdf-page-adapter").SurveyPdfCacheDocument|null;
  sourcePageIndex?:number;
  floorId: string;
  pageIndex: number;
  pageKey: string;
  viewportScale: number;
  retainAnnotationAppearances?: boolean;
  debugLogs?: boolean;
}) {
  const editScope = useImportedPdfAnnotationEditPageScope(pageKey);
  const sourceDocuments=useRef(new Map<string,Promise<import("./survey-pdf-page-adapter").SurveyPdfCacheDocument&{destroy:()=>Promise<void>}>>());
  useEffect(()=>()=>{for(const pending of sourceDocuments.current.values())void pending.then(doc=>doc.destroy()).catch(()=>{});sourceDocuments.current.clear();},[]);
  const sourceDocument=useCallback(async(origin:import("@/lib/imported-annotation-copy-origin").ImportedAnnotationCopyOrigin)=>{
    if(cacheDocument&&origin.assetId===editScope?.assetId)return cacheDocument;
    let pending=sourceDocuments.current.get(origin.assetId);
    if(!pending){pending=import("react-pdf").then(({pdfjs})=>pdfjs.getDocument({url:`/api/floor-assets/${encodeURIComponent(origin.assetId)}/file`}).promise as unknown as Promise<import("./survey-pdf-page-adapter").SurveyPdfCacheDocument&{destroy:()=>Promise<void>}>).catch(error=>{
      if(sourceDocuments.current.get(origin.assetId)===pending)sourceDocuments.current.delete(origin.assetId);
      throw error;
    });sourceDocuments.current.set(origin.assetId,pending);}
    return await pending;
  },[cacheDocument,editScope?.assetId]);
  const sourcePage=useCallback(async(origin:import("@/lib/imported-annotation-copy-origin").ImportedAnnotationCopyOrigin)=>(await sourceDocument(origin)).getPage(origin.sourcePageIndex+1) as Promise<PdfAnnotationPage>,[sourceDocument]);
  const copyDefaults=useCallback((annotations:PdfImportedAnnotation[])=>withImportedCopyDefaults(annotations,sourceDocument),[sourceDocument]);
  const [annotations, setAnnotationState] = useState<PdfImportedAnnotation[]>([]);
  const [readyKey, setReadyKey] = useState<string | null>(null);
  const editedText=useImportedTextAppearances(annotations,cacheDocument,sourceDocument,retainAnnotationAppearances);
  const annotationMutationVersionRef = useRef(0);
  const setAnnotations = useCallback<
    Dispatch<SetStateAction<PdfImportedAnnotation[]>>
  >((update) => {
    annotationMutationVersionRef.current += 1;
    setAnnotationState(update);
  }, []);
  const [annotationAppearances, setAnnotationAppearances] = useState<
    ReadonlyMap<string, PdfImportedAnnotationAppearance>
  >(new Map());
  const [unsupportedAppearanceIds, setUnsupportedAppearanceIds] = useState<
    ReadonlySet<string>
  >(new Set());
  const [selectedAnnotationIds, setSelectedAnnotationIdSet] = useState<
    ReadonlySet<string>
  >(
    new Set(),
  );
  const [selectedAnnotationId, setSelectedAnnotationPrimaryId] = useState<
    string | null
  >(null);
  const annotationMetadataLoadRef = useRef<{
    page: PdfAnnotationPage;
    cacheDocument: typeof cacheDocument;
    sourcePageIndex: number;
    pageKey: string;
    viewportScale: number;
    promise: Promise<PdfAnnotationMetadataLoad>;
  } | null>(null);
  const annotationLoadRef = useRef<{
    page: PdfAnnotationPage;
    cacheDocument: typeof cacheDocument;
    sourcePageIndex: number;
    key: string;
    id: symbol;
    promise: Promise<PdfImportedAnnotation[]>;
  } | null>(null);
  const appearanceLoadRef = useRef<{
    page: PdfAnnotationPage;
    key: string;
    promise: Promise<void>;
  } | null>(null);
  const appearanceAbortRef = useRef<AbortController | null>(null);
  const appearanceRetentionRef = useRef({
    retain: retainAnnotationAppearances,
    generation: 0,
  });
  useLayoutEffect(() => {
    if (appearanceRetentionRef.current.retain === retainAnnotationAppearances) {
      return;
    }
    // Invalidate at commit so metadata microtasks cannot beat eviction.
    appearanceRetentionRef.current = {
      retain: retainAnnotationAppearances,
      generation: appearanceRetentionRef.current.generation + 1,
    };
  }, [retainAnnotationAppearances]);
  const appearancesRef = useRef<
    ReadonlyMap<string, PdfImportedAnnotationAppearance>
  >(new Map());
  const annotationEditScopeKey = useMemo(
    () => (editScope ? JSON.stringify(editScope) : "unscoped"),
    [editScope],
  );
  const annotationCacheKey = `${pageKey}\u0000${viewportScale}\u0000${annotationEditScopeKey}`;

  useLayoutEffect(() => () => {
    // A late default read belongs to its source, even before the replacement loads.
    annotationLoadRef.current = null;
  }, [cacheDocument, sourcePageIndex, annotationCacheKey]);

  const setSelectedAnnotationId = useCallback((id: string | null) => {
    setSelectedAnnotationPrimaryId(id);
    setSelectedAnnotationIdSet(id ? new Set([id]) : new Set());
  }, []);

  const setSelectedAnnotationIds = useCallback((ids: string[]) => {
    setSelectedAnnotationPrimaryId(ids.at(-1) ?? null);
    setSelectedAnnotationIdSet(new Set(ids));
  }, []);

  useEffect(() => {
    appearancesRef.current = annotationAppearances;
  }, [annotationAppearances]);

  useLayoutEffect(
    () => () => {
      annotationLoadRef.current=null;
      appearanceRetentionRef.current = {
        retain: false,
        generation: appearanceRetentionRef.current.generation + 1,
      };
      appearanceAbortRef.current?.abort();
      for (const appearance of appearancesRef.current.values()) {
        appearance.canvas.width = 0;
        appearance.canvas.height = 0;
      }
    },
    [],
  );

  useEffect(() => {
    if (retainAnnotationAppearances) return;
    appearanceAbortRef.current?.abort();
    appearanceAbortRef.current = null;
    appearanceLoadRef.current = null;
    if (appearancesRef.current.size === 0) return;
    for (const appearance of appearancesRef.current.values()) {
      appearance.canvas.width = 0;
      appearance.canvas.height = 0;
    }
    const emptyAppearances = new Map<string, PdfImportedAnnotationAppearance>();
    appearancesRef.current = emptyAppearances;
    setAnnotationAppearances(emptyAppearances);
    setUnsupportedAppearanceIds(
      new Set(
        annotations
          .filter((annotation) => !annotation.geometryPaths?.length)
          .map((annotation) => annotation.id),
      ),
    );
  }, [annotations, retainAnnotationAppearances]);

  const publishCopyDefaults=useCallback((resolved:PdfImportedAnnotation[])=>{
    const defaults=new Map(resolved.filter(annotation=>annotation.sourceOpacity!==undefined).map(annotation=>[annotation.id,annotation]));if(!defaults.size)return;
    setAnnotationState(current=>{let changed=false;const next=current.map(annotation=>{const original=defaults.get(annotation.id),origin=annotation.copyOrigin;if(!original||annotation.sourceOpacity!==undefined&&(!importedMarkupKind(annotation.subtype)||annotation.sourceMarkup!==undefined)||!origin||origin.assetId!==original.copyOrigin?.assetId||origin.sourcePageIndex!==original.copyOrigin.sourcePageIndex||origin.annotation.id!==original.copyOrigin.annotation.id)return annotation;changed=true;return {...annotation,sourceOpacity:original.sourceOpacity,sourceMarkup:original.sourceMarkup,sourceMarkupSize:original.sourceMarkupSize,sourceText:original.sourceText,sourceTextStyle:original.sourceTextStyle,sourceTextFrame:original.sourceTextFrame,rotation:annotation.rotation+(annotation.sourceTextFrame?0:original.sourceTextFrame?.rotation??0),metadata:{...original.metadata,...annotation.metadata}};});return changed?next:current;});
  },[]);

  useEffect(()=>{
    const missing=annotations.filter(annotation=>annotation.copyOrigin&&(annotation.sourceOpacity===undefined||importedMarkupKind(annotation.subtype)&&annotation.sourceMarkup===undefined));if(!missing.length)return;
    let active=true;
    void copyDefaults(missing).then(resolved=>{
      if(!active)return;
      publishCopyDefaults(resolved);
    }).catch(()=>{});
    return()=>{active=false;};
  },[annotations,copyDefaults,publishCopyDefaults]);

  const loadAnnotations = useCallback(
    (page: PdfAnnotationPage): Promise<PdfImportedAnnotation[]> => {
      if (
        annotationLoadRef.current?.page === page &&
        annotationLoadRef.current.cacheDocument === cacheDocument &&
        annotationLoadRef.current.sourcePageIndex === sourcePageIndex &&
        annotationLoadRef.current.key === annotationCacheKey
      ) {
        const cached=annotationLoadRef.current;
        const retry=cached.promise.then(async mapped=>{
          if(!mapped.some(annotation=>annotation.copyOrigin&&(annotation.sourceOpacity===undefined||importedMarkupKind(annotation.subtype)&&annotation.sourceMarkup===undefined)))return mapped;
          const resolved=await copyDefaults(mapped);
          // Retry defaults only; a cached metadata read must not reset newer edits.
          if(annotationLoadRef.current===cached&&cached.promise===retry)publishCopyDefaults(resolved);
          return resolved;
        });
        cached.promise=retry;
        return retry;
      }
      const startedAt = performance.now();
      let metadataPromise: Promise<PdfAnnotationMetadataLoad>;
      if (
        annotationMetadataLoadRef.current?.page === page &&
        annotationMetadataLoadRef.current.cacheDocument === cacheDocument &&
        annotationMetadataLoadRef.current.sourcePageIndex === sourcePageIndex &&
        annotationMetadataLoadRef.current.pageKey === pageKey &&
        annotationMetadataLoadRef.current.viewportScale === viewportScale
      ) {
        metadataPromise = annotationMetadataLoadRef.current.promise;
      } else {
        metadataPromise = (async () => {
          const rawAnnotations = await Promise.all((await page.getAnnotations({ intent: "display" })).map(raw=>resolveImportedMarkupLink(raw,cacheDocument)));
          const originalDocument=cacheDocument&&rawAnnotations.length?await originalImportedDocument(cacheDocument).catch(()=>undefined):undefined;
          for(const [key,raw] of originalDocument?.markups??[]){if(key.startsWith(`${sourcePageIndex}:`)&&!rawAnnotations.some(a=>a.id===raw.id))rawAnnotations.push(raw);}
          const originalStyles=originalDocument?.styles??new Map();
          const textContent=rawAnnotations.some(a=>importedMarkupKind(a.subtype))?await page.getTextContent?.().catch(()=>undefined):undefined;
          const mapped = rawAnnotations
            .filter((annotation) =>
              isControlledImportedPdfAnnotation(annotation.subtype),
            )
            .map((annotation, index) =>
              mapPdfAnnotation({...annotation,textFrame:originalDocument?.textFrames.get(`${sourcePageIndex}:${annotation.id}`)}, index, page, pageKey, viewportScale),
            )
            .filter((annotation): annotation is PdfImportedAnnotation =>
              Boolean(annotation),
            ).map(annotation=>{const raw=rawAnnotations.find(a=>a.id===annotation.id),viewport=page.getViewport({scale:viewportScale}),sourceMarkup=raw?readImportedTextMarkup(raw,viewport,textContent):undefined;const original=originalStyles.get(`${sourcePageIndex}:${annotation.id}`);return {...annotation,sourcePageIndex,...(sourceMarkup?{sourceMarkup,sourceMarkupSize:{width:viewport.width!,height:viewport.height!}}:{}),...(original?{sourceOpacity:original.opacity,sourceText:original.text,sourceTextStyle:annotation.subtype==='FreeText'?original:undefined,metadata:{...annotation.metadata,fillColor:original.fillColor}}:{})};});
          const viewport = page.getViewport({ scale: viewportScale });
          const pageWidth = viewport.width ?? Number.NaN;
          const pageHeight = viewport.height ?? Number.NaN;
          return {
            mapped,
            pageSize:
              Number.isFinite(pageWidth) &&
              pageWidth > 0 &&
              Number.isFinite(pageHeight) &&
              pageHeight > 0
                ? { width: pageWidth, height: pageHeight }
                : null,
            total: rawAnnotations.length,
          };
        })();
        annotationMetadataLoadRef.current = {
          page,
          cacheDocument,
          sourcePageIndex,
          pageKey,
          viewportScale,
          promise: metadataPromise,
        };
      }
      const loadId = Symbol("pdf-annotation-load");
      const annotationMutationVersion = annotationMutationVersionRef.current;
      const promise = (async () => {
        try {
          const { mapped, pageSize, total } = await metadataPromise;
          const hydrated = await copyDefaults(
            editScope && pageSize
              ? applyImportedPdfAnnotationEdits(
                  mapped,
                  editScope.initialEdits,
                  pageSize.width,
                  pageSize.height,
                )
              : mapped);
          if (
            annotationLoadRef.current?.id === loadId &&
            annotationMutationVersionRef.current === annotationMutationVersion
          ) {
            setAnnotationState(hydrated);
          }
          if (debugLogs) {
            console.log("[pdf:annotations:loaded]", {
              floorId,
              pageIndex,
              pageKey,
              total,
              selectable: mapped.length,
              ms: Math.round((performance.now() - startedAt) * 10) / 10,
              subtypes: Array.from(new Set(mapped.map((a) => a.subtype))).slice(
                0,
                8,
              ),
            });
          }
          return hydrated;
        } catch (err) {
          if (annotationLoadRef.current?.id === loadId) {
            annotationLoadRef.current = null;
          }
          if (annotationMetadataLoadRef.current?.promise === metadataPromise) {
            annotationMetadataLoadRef.current = null;
          }
          console.warn("[pdf:annotations:load-failed]", {
            floorId,
            pageIndex,
            pageKey,
            err,
          });
          return [];
        }
      })();
      annotationLoadRef.current = {
        page,
        cacheDocument,
        sourcePageIndex,
        key: annotationCacheKey,
        id: loadId,
        promise,
      };
      return promise;
    },
    [
      annotationCacheKey,
      cacheDocument,
      copyDefaults,
      debugLogs,
      editScope,
      floorId,
      pageIndex,
      sourcePageIndex,
      pageKey,
      publishCopyDefaults,
      viewportScale,
    ],
  );

  const loadAnnotationAppearances = useCallback(
    (page: PdfAnnotationPage) => {
      if (
        appearanceLoadRef.current?.page === page &&
        appearanceLoadRef.current.key === annotationCacheKey
      ) {
        return appearanceLoadRef.current.promise;
      }
      const retentionGeneration = appearanceRetentionRef.current.generation;
      const shouldRetainThisLoad = () =>
        appearanceRetentionRef.current.retain &&
        appearanceRetentionRef.current.generation === retentionGeneration;
      const controller = new AbortController();
      appearanceAbortRef.current?.abort();
      appearanceAbortRef.current = controller;
      const promise = (async () => {
        const mapped = await loadAnnotations(page);
        if (!controller.signal.aborted && shouldRetainThisLoad() && mapped.length === 0) {
          setReadyKey(annotationCacheKey);
        }
        if (
          controller.signal.aborted ||
          !shouldRetainThisLoad() ||
          mapped.length === 0
        ) {
          if (appearanceAbortRef.current === controller) {
            appearanceLoadRef.current = null;
          }
          return;
        }
        const startedAt = performance.now();
        try {
          const result = await renderImportedPdfAnnotationAppearances({
            page,
            annotations: mapped.filter(annotation=>!annotation.copyOrigin).map(annotation=>annotation.copySourceId?{...annotation,id:annotation.copySourceId}:annotation),
            signal: controller.signal,
          });
          for(const annotation of mapped){
            if(annotation.copyOrigin){const page=await sourcePage(annotation.copyOrigin);const originAnnotation=annotation.copyOrigin.annotation;const source=await renderImportedPdfAnnotationAppearances({page,annotations:[originAnnotation],signal:controller.signal});const appearance=source.appearances.get(originAnnotation.id);if(appearance)result.appearances.set(annotation.id,appearance);else result.unsupportedIds.push(annotation.id);}
            else if(annotation.copySourceId){const appearance=result.appearances.get(annotation.copySourceId);if(appearance)result.appearances.set(annotation.id,appearance);}
          }
          if (controller.signal.aborted || !shouldRetainThisLoad()) {
            for (const appearance of result.appearances.values()) {
              appearance.canvas.width = 0;
              appearance.canvas.height = 0;
            }
            return;
          }
          for (const appearance of appearancesRef.current.values()) {
            appearance.canvas.width = 0;
            appearance.canvas.height = 0;
          }
          appearancesRef.current = result.appearances;
          setAnnotationAppearances(result.appearances);
          const geometryFallbackIds = new Set(
            mapped
              .filter((annotation) => annotation.geometryPaths?.length)
              .map((annotation) => annotation.id),
          );
          setUnsupportedAppearanceIds(
            new Set(
              result.unsupportedIds.filter(
                (id) => !geometryFallbackIds.has(id),
              ),
            ),
          );
          if (debugLogs) {
            console.log("[pdf:annotations:appearances-loaded]", {
              floorId,
              pageIndex,
              pageKey,
              appearanceCount: result.appearances.size,
              unsupportedCount: result.unsupportedIds.length,
              passCount: result.passCount,
              rasterScale: result.rasterScale,
              ms: Math.round((performance.now() - startedAt) * 10) / 10,
            });
          }
        } catch (err) {
          if (
            typeof err === "object" &&
            err !== null &&
            "name" in err &&
            err.name === "AbortError"
          ) {
            if (appearanceAbortRef.current === controller) {
              appearanceLoadRef.current = null;
            }
            return;
          }
          if (appearanceAbortRef.current === controller) {
            appearanceLoadRef.current = null;
          }
          console.warn("[pdf:annotations:appearance-load-failed]", {
            floorId,
            pageIndex,
            pageKey,
            err,
          });
        } finally {
          if (!controller.signal.aborted && shouldRetainThisLoad()) {
            setReadyKey(annotationCacheKey);
          }
        }
      })();
      appearanceLoadRef.current = { page, key: annotationCacheKey, promise };
      return promise;
    }, [
      annotationCacheKey,
      debugLogs,
      floorId,
      loadAnnotations,
      sourcePage,
      pageIndex,
      pageKey,
    ],
  );

  const composedAppearances=useMemo(()=>{
    const result=new Map<string,PdfImportedAnnotationAppearance>(annotationAppearances);
    for(const id of editedText.errors){const appearance=result.get(id);if(appearance)result.set(id,{...appearance,previewError:true});}
    for(const annotation of annotations){const rendered=editedText.rendered.get(annotation.id);if(rendered&&rendered.key===importedTextAppearanceKey(annotation)&&rendered.appearance.canvas.width)result.set(annotation.id,rendered.appearance);}
    return result;
  },[annotationAppearances,annotations,editedText.errors,editedText.rendered]);
  return {
    ready: readyKey === annotationCacheKey && annotations.every(annotation =>
      annotation.hidden || !hasImportedTextPaint(annotation) || editedText.errors.has(annotation.id) ||
      editedText.rendered.get(annotation.id)?.key === importedTextAppearanceKey(annotation)),
    annotations,
    annotationAppearances:composedAppearances,
    unsupportedAppearanceIds,
    selectedAnnotationId,
    selectedAnnotationIds,
    setAnnotations,
    setSelectedAnnotationId,
    setSelectedAnnotationIds,
    loadAnnotations,
    loadAnnotationAppearances,
  };
}
