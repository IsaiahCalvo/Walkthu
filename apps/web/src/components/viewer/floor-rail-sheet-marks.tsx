"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { hiddenLayerIds, isOnHiddenLayer } from "@/lib/annotation-layers";
import { useWebFeatureOn } from "@/lib/use-web-feature";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
import { useLayers } from "./layers/layers-store";
import { PT_PER_PAGE_PX } from "./markup-units";
import { requestAllMarkups, useMarkupsSnapshot } from "./markups/markups-store";
import { DrawnMark, SolidHighlights } from "./stroke-layer/drawn-mark";
import { pageTintIds } from "./stroke-layer/page-tint";
import type { PageSizePt } from "./stroke-layer/measure-tool";
import { MeasuredReadings } from "./stroke-layer/measured-mark";
import { useIsReadonly } from "./viewer-mode";

/** Each page's marks as the page shows them, for the page pictures. Asks for every page's once. */
export function useSheetMarks(walkthroughId: string | undefined, active: boolean) {
  const snapshot = useMarkupsSnapshot(walkthroughId ?? "");
  const hasLayers = useWebFeatureOn("layers");
  const readonly = useIsReadonly();
  const layersOn = hasLayers && !readonly && Boolean(walkthroughId);
  const { layers } = useLayers(walkthroughId ?? "", layersOn);
  useEffect(() => {
    if (active && walkthroughId) requestAllMarkups(walkthroughId);
  }, [active, walkthroughId]);
  const { annotationsByPage, pageSizes } = snapshot;
  return useMemo(() => {
    const hidden = layersOn ? hiddenLayerIds(layers) : null;
    const marksOf = (pageKey: string) => {
      const marks = annotationsByPage[pageKey];
      return hidden ? marks?.filter(({ stroke }) => !isOnHiddenLayer(stroke, layers, hidden)) : marks;
    };
    return { marksOf, pageSizes };
  }, [annotationsByPage, layers, layersOn, pageSizes]);
}

/**
 * A page's own marks over its picture, drawn by the same code as on the page
 * (Survey's PageMarksOverlay.jsx). They are drawn only while the picture is in
 * view, so a long file costs nothing for the pages out of sight.
 */
export const SheetMarks = memo(function SheetMarks({
  entry,
  marks,
  size,
  loadSize,
}: {
  entry: SheetEntry;
  marks: readonly AnnotationRecord[];
  /** The page's paper size, where the viewer or the picture knows it. */
  size: PageSizePt | null;
  loadSize?: (entry: SheetEntry) => Promise<PageSizePt | null>;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const [inView, setInView] = useState(typeof IntersectionObserver !== "function");
  const [loaded, setLoaded] = useState<{ entry: SheetEntry; size: PageSizePt | null } | null>(null);
  useEffect(() => {
    if (!ref.current || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver((seen) => setInView(seen.some((item) => item.isIntersecting)), {
      rootMargin: "200px 0px",
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const wanted = inView && !size && marks.length > 0;
  useEffect(() => {
    if (!wanted || !loadSize) return;
    let current = true;
    // A page that can't be opened just shows no marks.
    loadSize(entry).then((found) => current && setLoaded({ entry, size: found }), () => undefined);
    return () => {
      current = false;
    };
  }, [entry, loadSize, wanted]);

  const paper = size ?? (loaded?.entry === entry ? loaded.size : null);
  const pageRect = useMemo(
    () => (paper ? { w: paper.width / PT_PER_PAGE_PX, h: paper.height / PT_PER_PAGE_PX } : { w: 1, h: 1 }),
    [paper],
  );
  // An image has no paper size of its own, so its marks are sized in page px.
  const printed = entry.assetFormat === "pdf" || Boolean(entry.blank);
  // Highlights mix with the picture under them, as on the page (page-tint.tsx).
  const [tintBox, setTintBox] = useState<SVGSVGElement | null>(null);
  const tintIds = useMemo(() => pageTintIds(inView && paper ? marks : []), [inView, marks, paper]);
  return (
    <>
    {tintIds.size > 0 ? (
      <svg
        ref={setTintBox}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 block h-full w-full overflow-hidden mix-blend-multiply"
        viewBox={`0 0 ${pageRect.w} ${pageRect.h}`}
      />
    ) : null}
    <svg
      ref={ref}
      aria-hidden="true"
      data-sheet-marks=""
      className="pointer-events-none absolute inset-0 block h-full w-full overflow-hidden"
      viewBox={`0 0 ${pageRect.w} ${pageRect.h}`}
    >
      {inView && paper ? (
        <SolidHighlights marks={marks} pageRect={pageRect} unitScale={printed ? 1 / PT_PER_PAGE_PX : 1} />
      ) : null}
      {inView && paper
        ? marks.map((mark) => (
            <DrawnMark
              key={mark.id}
              plain
              annotation={mark}
              stroke={mark.stroke}
              pageRect={pageRect}
              pageSizePt={printed ? paper : null}
              unitScale={printed ? 1 / PT_PER_PAGE_PX : 1}
              tint={tintIds.has(mark.id) ? tintBox : null}
            />
          ))
        : null}
      {inView && paper && printed
        ? marks.map((mark) =>
            mark.stroke.measure ? (
              <MeasuredReadings key={mark.id} stroke={mark.stroke} size={paper} pageWidth={pageRect.w} screenToLocal={1} />
            ) : null,
          )
        : null}
    </svg>
    </>
  );
});
