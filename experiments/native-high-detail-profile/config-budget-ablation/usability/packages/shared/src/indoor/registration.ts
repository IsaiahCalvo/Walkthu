import type { IndoorPagePoint, IndoorRegistration } from "./types";

export const indoorFinite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
export const indoorId = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

export function validIndoorPage(point: IndoorPagePoint): boolean {
  return !!point && indoorId(point.documentId) && indoorId(point.assetId) &&
    Number.isSafeInteger(point.pageIndex) && point.pageIndex >= 0 &&
    indoorFinite(point.xPct) && point.xPct >= 0 && point.xPct <= 1 &&
    indoorFinite(point.yPct) && point.yPct >= 0 && point.yPct <= 1 &&
    indoorFinite(point.width) && point.width > 0 && indoorFinite(point.height) && point.height > 0;
}

export function sameIndoorPage(a: IndoorPagePoint, b: IndoorPagePoint): boolean {
  return a.documentId === b.documentId && a.assetId === b.assetId &&
    a.pageIndex === b.pageIndex && a.width === b.width && a.height === b.height;
}

export type IndoorTiePoint = {
  fixEventId: string;
  physicalFloorId: string | null;
  page: IndoorPagePoint;
  providerKey: string;
  xM: number;
  yM: number;
  /** Source Y must be reflected when the horizontal frame is right-handed relative to up. */
  providerYSign: 1 | -1;
};

/** Two explicit fixes establish a conditional similarity; page adjacency supplies none. */
export function registerIndoorTiePoints(
  first: IndoorTiePoint,
  second: IndoorTiePoint,
  minDistanceM = 0.5,
  minDistancePx = 10,
): IndoorRegistration | null {
  if (!validIndoorPage(first.page) || !validIndoorPage(second.page) ||
      !indoorId(first.providerKey) || first.providerKey !== second.providerKey ||
      !indoorId(first.physicalFloorId) || first.physicalFloorId !== second.physicalFloorId ||
      !sameIndoorPage(first.page, second.page) || !indoorId(first.fixEventId) || !indoorId(second.fixEventId) ||
      ![1, -1].includes(first.providerYSign) || first.providerYSign !== second.providerYSign ||
      ![first.xM, first.yM, second.xM, second.yM, minDistanceM, minDistancePx].every(indoorFinite) ||
      minDistanceM <= 0 || minDistancePx <= 0) return null;
  const dx = second.xM - first.xM;
  const dy = (second.yM - first.yM) * first.providerYSign;
  const px = (second.page.xPct - first.page.xPct) * first.page.width;
  const py = (second.page.yPct - first.page.yPct) * first.page.height;
  const distance = Math.hypot(dx, dy);
  if (!indoorFinite(distance) || distance < minDistanceM || Math.hypot(px, py) < minDistancePx) return null;
  // Normalize before multiplication to avoid squaring arbitrarily large source positions.
  const ux = dx / distance;
  const uy = dy / distance;
  const a = (px * ux + py * uy) / distance;
  const b = (py * ux - px * uy) / distance;
  const tx = first.page.xPct * first.page.width - a * first.xM + b * first.yM * first.providerYSign;
  const ty = first.page.yPct * first.page.height - b * first.xM - a * first.yM * first.providerYSign;
  const scale = Math.hypot(a, b);
  if (![a, b, tx, ty, scale].every(indoorFinite) || scale <= 0) return null;
  return {
    providerKey: first.providerKey, documentId: first.page.documentId, assetId: first.page.assetId,
    pageIndex: first.page.pageIndex, physicalFloorId: first.physicalFloorId,
    width: first.page.width, height: first.page.height, a, b, tx, ty, providerYSign: first.providerYSign,
    anchorEventIds: [first.fixEventId, second.fixEventId], correctionEventId: null,
    basis: "two-explicit-location-fixes-similarity-assumption",
  };
}

export function projectIndoorPose(registration: IndoorRegistration, xM: number, yM: number) {
  const xPct = (registration.a * xM - registration.b * yM * registration.providerYSign + registration.tx) / registration.width;
  const yPct = (registration.b * xM + registration.a * yM * registration.providerYSign + registration.ty) / registration.height;
  if (![xPct, yPct].every(indoorFinite)) return null;
  return { documentId: registration.documentId, assetId: registration.assetId,
    pageIndex: registration.pageIndex, width: registration.width, height: registration.height,
    xPct, yPct, inside: xPct >= 0 && xPct <= 1 && yPct >= 0 && yPct <= 1 };
}

/** A later explicit current-location fix changes translation only; prior route stays immutable. */
export function correctIndoorTranslation(registration: IndoorRegistration, point: IndoorTiePoint) {
  if (!validIndoorPage(point.page) || registration.providerKey !== point.providerKey ||
      !indoorId(point.fixEventId) || ![point.xM, point.yM].every(indoorFinite) ||
      point.providerYSign !== registration.providerYSign ||
      registration.physicalFloorId !== point.physicalFloorId ||
      registration.documentId !== point.page.documentId || registration.assetId !== point.page.assetId ||
      registration.pageIndex !== point.page.pageIndex || registration.width !== point.page.width ||
      registration.height !== point.page.height) return null;
  const tx = point.page.xPct * point.page.width - registration.a * point.xM + registration.b * point.yM * registration.providerYSign;
  const ty = point.page.yPct * point.page.height - registration.b * point.xM - registration.a * point.yM * registration.providerYSign;
  return [tx, ty].every(indoorFinite) ? { ...registration, tx, ty, correctionEventId: point.fixEventId } : null;
}
