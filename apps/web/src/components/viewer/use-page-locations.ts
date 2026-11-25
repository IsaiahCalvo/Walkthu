"use client";

import { useCallback, useMemo, useState } from "react";
import type { PageLocationRecord } from "@/lib/walkthroughs";

function sameKey(a: PageLocationRecord, b: PageLocationRecord) {
  return a.floorId === b.floorId && a.pageIndex === b.pageIndex;
}

/** The loaded list with this session's saves on top; a save is the newer value. */
export function mergePageLocations(
  loaded: readonly PageLocationRecord[],
  saved: readonly PageLocationRecord[],
): PageLocationRecord[] {
  if (saved.length === 0) return loaded as PageLocationRecord[];
  return [
    ...loaded.filter((page) => !saved.some((mine) => sameKey(mine, page))),
    ...saved,
  ];
}

/**
 * Each page's Building, Wing and Floor (KAL-587), as loaded plus what was saved
 * from the page menu since. The page menu and the Node pop-ups read the same
 * list, so a Node placed right after a save shows the new values (#362).
 * `undefined` while the `suite` flag is off.
 */
export function usePageLocations(loaded: PageLocationRecord[] | undefined) {
  const [saved, setSaved] = useState<PageLocationRecord[]>([]);
  const pageLocations = useMemo(
    () => (loaded ? mergePageLocations(loaded, saved) : undefined),
    [loaded, saved],
  );
  const rememberPageLocation = useCallback((page: PageLocationRecord) => {
    setSaved((current) => [...current.filter((other) => !sameKey(other, page)), page]);
  }, []);
  return { pageLocations, rememberPageLocation };
}
