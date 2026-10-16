// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Walkthu contributors. See components/viewer/page-links/LICENSE.
/** Document-relative adjacency only: these offsets express ordering, never metres or north. */
export const PAGE_SIDES = ["top", "right", "bottom", "left"] as const;
export type PageSide = (typeof PAGE_SIDES)[number];
export type LinkPage = {
  key: string;
  floorId: string;
  assetId: string;
  pageIndex: number;
  title: string;
  sheetNumber: number;
  physicalFloorId: string | null;
  physicalFloorLabel: string | null;
};
export type PageLink = {
  from: string;
  side: PageSide;
  to: string;
  /** Binding both revisions prevents a replacement PDF silently inheriting a stale link. */
  fromAssetId: string;
  toAssetId: string;
  status: "confirmed" | "pending-floor";
};
export const OPPOSITE_SIDE: Record<PageSide, PageSide> = {
  top: "bottom",
  right: "left",
  bottom: "top",
  left: "right",
};
const OFFSETS: Record<PageSide, readonly [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
};
export function neighborAt(
  links: readonly PageLink[],
  key: string,
  side: PageSide,
) {
  const link = links.find(
    (item) =>
      (item.from === key && item.side === side) ||
      (item.to === key && OPPOSITE_SIDE[item.side] === side),
  );
  return link ? { link, key: link.from === key ? link.to : link.from } : null;
}
export function unlinkPageSide(
  links: readonly PageLink[],
  key: string,
  side: PageSide,
) {
  const occupied = neighborAt(links, key, side);
  return occupied ? links.filter((link) => link !== occupied.link) : [...links];
}
function relativePosition(
  links: readonly PageLink[],
  from: string,
  to: string,
) {
  const queue: Array<{ key: string; x: number; y: number }> = [
    { key: from, x: 0, y: 0 },
  ];
  const seen = new Set([from]);
  for (let i = 0; i < queue.length; i += 1) {
    const current = queue[i];
    if (current.key === to) return current;
    for (const side of PAGE_SIDES) {
      const next = neighborAt(links, current.key, side);
      if (!next || seen.has(next.key)) continue;
      seen.add(next.key);
      const [dx, dy] = OFFSETS[side];
      queue.push({ key: next.key, x: current.x + dx, y: current.y + dy });
    }
  }
  return null;
}
export type LinkReview = {
  allowed: boolean;
  reason: string | null;
  displaced: PageLink[];
  status: PageLink["status"];
  existing: boolean;
};
export function reviewPageLink(
  pages: readonly LinkPage[],
  links: readonly PageLink[],
  from: string,
  side: PageSide,
  to: string,
): LinkReview {
  const source = pages.find((p) => p.key === from);
  const target = pages.find((p) => p.key === to);
  const status =
    source?.physicalFloorId && target?.physicalFloorId
      ? "confirmed"
      : "pending-floor";
  const result = { displaced: [], status, existing: false } satisfies Omit<
    LinkReview,
    "allowed" | "reason"
  >;
  const blocked = (reason: string): LinkReview => ({
    ...result,
    allowed: false,
    reason,
  });
  if (!source || !target) return blocked("This page is no longer available.");
  if (from === to) return blocked("A page cannot connect to itself.");
  if (
    source.physicalFloorId &&
    target.physicalFloorId &&
    source.physicalFloorId !== target.physicalFloorId
  )
    return blocked(
      "Different physical floor. Use a floor transition instead of a page edge.",
    );
  const pair = links.find(
    (l) => (l.from === from && l.to === to) || (l.from === to && l.to === from),
  );
  const sourceLink = neighborAt(links, from, side);
  if (pair && sourceLink?.key === to) {
    const validAssets =
      pages.find((p) => p.key === pair.from)?.assetId === pair.fromAssetId &&
      pages.find((p) => p.key === pair.to)?.assetId === pair.toAssetId;
    if (validAssets)
      return {
        ...result,
        allowed: false,
        reason: "Already connected on this side.",
        existing: true,
      };
    return blocked(
      "The plan revision changed. Unlink this outdated connection before reconnecting.",
    );
  }
  if (pair)
    return blocked(
      "These pages are already connected on another side. Unlink that connection first.",
    );
  const targetLink = neighborAt(links, to, OPPOSITE_SIDE[side]);
  const displaced = [
    ...new Set(
      [sourceLink?.link, targetLink?.link].filter((l): l is PageLink => !!l),
    ),
  ];
  const retained = links.filter((l) => !displaced.includes(l));
  // Unknown sheets remain unknown, but cannot bridge two incompatible confirmed floors.
  const componentKeys = new Set([from, to]);
  const queue = [from, to];
  for (let i = 0; i < queue.length; i += 1) {
    for (const edge of PAGE_SIDES) {
      const adjacent = neighborAt(retained, queue[i], edge);
      if (adjacent && !componentKeys.has(adjacent.key)) {
        componentKeys.add(adjacent.key);
        queue.push(adjacent.key);
      }
    }
  }
  const knownFloors = new Set(
    pages
      .filter((p) => componentKeys.has(p.key) && p.physicalFloorId)
      .map((p) => p.physicalFloorId),
  );
  if (knownFloors.size > 1)
    return blocked(
      "This would join pages on different confirmed physical floors through an unassigned page. Review floor grouping first.",
    );
  const position = relativePosition(retained, from, to);
  const [dx, dy] = OFFSETS[side];
  if (position && (position.x !== dx || position.y !== dy))
    return blocked(
      "This would contradict the existing page loop. Review the other connections first.",
    );
  return { allowed: true, reason: null, displaced, status, existing: false };
}
export function connectPageSide(
  pages: readonly LinkPage[],
  links: readonly PageLink[],
  from: string,
  side: PageSide,
  to: string,
  options: { replace?: boolean } = {},
): PageLink[] {
  const review = reviewPageLink(pages, links, from, side, to);
  if (!review.allowed)
    throw new Error(review.reason ?? "Connection is unavailable.");
  if (review.displaced.length && !options.replace)
    throw new Error("Confirm replacement of occupied sides first.");
  const source = pages.find((p) => p.key === from)!;
  const target = pages.find((p) => p.key === to)!;
  return [
    ...links.filter((l) => !review.displaced.includes(l)),
    {
      from,
      side,
      to,
      fromAssetId: source.assetId,
      toAssetId: target.assetId,
      status: review.status,
    },
  ];
}
/** An asset replacement invalidates both directions; retain no invisible reverse pointer. */
export function retainCurrentPageLinks(
  pages: readonly LinkPage[],
  links: readonly PageLink[],
) {
  const byKey = new Map(pages.map((p) => [p.key, p]));
  return links.filter(
    (l) =>
      byKey.get(l.from)?.assetId === l.fromAssetId &&
      byKey.get(l.to)?.assetId === l.toAssetId,
  );
}
