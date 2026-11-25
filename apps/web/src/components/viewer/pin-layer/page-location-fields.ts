import type { NodeRecord, PageLocationRecord } from "@/lib/walkthroughs";

/** The Building, Wing and Floor a Node takes from its page (KAL-587). */
export type PageLocationFields = Pick<NodeRecord, "building" | "wing" | "floorLabel">;

function pageKey(floorId: string, pageIndex: number) {
  return `${floorId}:${pageIndex}`;
}

/**
 * One entry per page that has a Building, Wing or Floor, keyed
 * `floorId:pageIndex`. Entries keep their identity while the list is the
 * same, so a memoized page overlay does not draw again for nothing.
 */
export function mapPageLocationFields(
  pageLocations: readonly PageLocationRecord[] | undefined,
): Map<string, PageLocationFields> {
  const byPage = new Map<string, PageLocationFields>();
  for (const page of pageLocations ?? []) {
    if (!page.building && !page.wing && !page.floorLabel) continue;
    byPage.set(pageKey(page.floorId, page.pageIndex), {
      building: page.building,
      wing: page.wing,
      floorLabel: page.floorLabel,
    });
  }
  return byPage;
}

export function pageLocationFieldsFor(
  byPage: ReadonlyMap<string, PageLocationFields>,
  floorId: string,
  pageIndex: number,
): PageLocationFields | null {
  return byPage.get(pageKey(floorId, pageIndex)) ?? null;
}

/**
 * The saved Node replaces its stand-in. When the save could not read back the
 * values the database copied from the page, the stand-in's page values stay,
 * so the pop-up never falls back to "No Building, Wing or Floor" (#362).
 */
export function keepStandInLocation(
  standIn: NodeRecord | undefined,
  saved: NodeRecord,
): NodeRecord {
  if (!standIn) return saved;
  return {
    ...saved,
    building: saved.building === undefined ? standIn.building : saved.building,
    wing: saved.wing === undefined ? standIn.wing : saved.wing,
    floorLabel: saved.floorLabel === undefined ? standIn.floorLabel : saved.floorLabel,
  };
}
