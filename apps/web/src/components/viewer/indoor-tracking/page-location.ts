import { toCanonical, fromCanonical, type IndoorPagePoint, type IndoorTrackingSnapshot, type TranslationDirection } from "@walkthrough/shared";
import { registeredMovementVector } from "./movement-estimate";
import { pageRotation, parsePageKey } from "../pin-layer/pin-coords";

export type TrackingAssetIds = Readonly<Record<string, string>>;

/** Scoped to this viewer: a page/floor storage key is never a physical-floor identity. */
export function trackingPageAtPoint(viewport: HTMLElement, assetIds: TrackingAssetIds,
  clientX: number, clientY: number): IndoorPagePoint | null {
  for (const wrapper of viewport.querySelectorAll<HTMLElement>("[data-page-key]")) {
    const key = parsePageKey(wrapper.dataset.pageKey);
    if (!key || !assetIds[key.floorId]) continue;
    const domAssetId = wrapper.dataset.pdfAssetId ?? wrapper.closest<HTMLElement>("[data-active-asset-id]")?.dataset.activeAssetId;
    if (domAssetId && domAssetId !== assetIds[key.floorId]) continue;
    const rect = wrapper.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || clientX < rect.left || clientX > rect.right ||
        clientY < rect.top || clientY > rect.bottom) continue;
    const image = !wrapper.dataset.pdfAssetId ? wrapper.querySelector<HTMLImageElement>('img[data-testid="image-renderer"]') : null;
    const width = Number(wrapper.dataset.pageSourceWidth) || image?.naturalWidth || 0;
    const height = Number(wrapper.dataset.pageSourceHeight) || image?.naturalHeight || 0;
    if (![width, height].every(value => Number.isFinite(value) && value > 0)) return null;
    const point = toCanonical({ pageIndex: key.pageIndex, pxX: clientX - rect.left,
      pxY: clientY - rect.top, pageRect: rect, rotation: pageRotation(wrapper) });
    return { documentId: key.floorId, assetId: assetIds[key.floorId], ...point, width, height };
  }
  return null;
}

export function trackingMarkerInViewport(viewport: HTMLElement, assetIds: TrackingAssetIds,
  page: IndoorPagePoint): { left: number; top: number } | null {
  if (assetIds[page.documentId] !== page.assetId || page.xPct < 0 || page.xPct > 1 ||
      page.yPct < 0 || page.yPct > 1) return null;
  const wrapper = [...viewport.querySelectorAll<HTMLElement>("[data-page-key]")]
    .find(element => element.dataset.pageKey === `${page.documentId}:${page.pageIndex}`);
  if (!wrapper) return null;
  const domAssetId = wrapper.dataset.pdfAssetId ?? wrapper.closest<HTMLElement>("[data-active-asset-id]")?.dataset.activeAssetId;
  if (domAssetId && domAssetId !== page.assetId) return null;
  const rect = wrapper.getBoundingClientRect();
  const outer = viewport.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const point = fromCanonical({ coord: page, pageRect: rect, rotation: pageRotation(wrapper) });
  const left = rect.left + point.pxX - outer.left;
  const top = rect.top + point.pxY - outer.top;
  return left >= 0 && top >= 0 && left <= outer.width && top <= outer.height ? { left, top } : null;
}

/** Reuse the PDF coordinate transform for the derivative, including page rotation
 * and actual rendered axis scales. Scroll changes the origin, not direction. */
export function trackingMovementInViewport(viewport: HTMLElement, assetIds: TrackingAssetIds,
  snapshot: IndoorTrackingSnapshot, direction: TranslationDirection | null): { left: number; top: number; angleDeg: number } | null {
  const vector = registeredMovementVector(snapshot, direction), page = snapshot.pageEstimate;
  if (!vector || !page) return null;
  const marker = trackingMarkerInViewport(viewport, assetIds, page);
  if (!marker) return null;
  const wrapper = [...viewport.querySelectorAll<HTMLElement>("[data-page-key]")]
    .find(element => element.dataset.pageKey === `${page.documentId}:${page.pageIndex}`);
  if (!wrapper) return null;
  const rect = wrapper.getBoundingClientRect(), rotation = pageRotation(wrapper);
  const origin = fromCanonical({ coord: { pageIndex: page.pageIndex, xPct: 0, yPct: 0 }, pageRect: rect, rotation });
  const tip = fromCanonical({ coord: { pageIndex: page.pageIndex, xPct: vector.x/page.width, yPct: vector.y/page.height }, pageRect: rect, rotation });
  const dx = tip.pxX-origin.pxX, dy = tip.pxY-origin.pxY;
  if (![dx, dy].every(Number.isFinite) || Math.hypot(dx, dy) === 0) return null;
  return { ...marker, angleDeg: Math.atan2(dy, dx)*180/Math.PI };
}
