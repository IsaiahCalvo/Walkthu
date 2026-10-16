import type { LinkPage, PageLink } from "@/lib/indoor-page-links";
/** Unknown sheets cannot hide contradictory known levels elsewhere in a linked group. */
export function conflictingLevelPages(pages: readonly LinkPage[], links: readonly PageLink[]): Set<string> {
  const byKey = new Map(pages.map(page => [page.key, page]));
  const adjacency = new Map<string, string[]>();
  for (const link of links) {
    if (byKey.get(link.from)?.assetId !== link.fromAssetId || byKey.get(link.to)?.assetId !== link.toAssetId) continue;
    adjacency.set(link.from, [...(adjacency.get(link.from) ?? []), link.to]);
    adjacency.set(link.to, [...(adjacency.get(link.to) ?? []), link.from]);
  }
  const seen = new Set<string>(), conflicts = new Set<string>();
  for (const page of pages) {
    if (seen.has(page.key)) continue;
    const queue = [page.key], levels = new Set<string>(); seen.add(page.key);
    for (let i = 0; i < queue.length; i++) {
      const level = byKey.get(queue[i])?.physicalFloorId; if (level) levels.add(level);
      for (const next of adjacency.get(queue[i]) ?? []) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
    if (levels.size > 1) queue.forEach(key => conflicts.add(key));
  }
  return conflicts;
}
