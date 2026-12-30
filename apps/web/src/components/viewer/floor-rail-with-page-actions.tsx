"use client";

// The floor rail with its page menu, page drag and page locations, shared by
// the react-pdf viewer and Survey's page engine viewer (KAL-953). Moved as is
// from walkthrough-viewer.tsx.

import { orUnreachable } from "@/lib/server-reach";
import { useCallback, useEffect, useMemo } from "react";
import type { PageLocationRecord } from "@/lib/walkthroughs";
import { pageOrderKey } from "@/lib/page-order";
import { savePageLocationAction } from "@/app/actions/page-location-actions";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { isDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import type { SheetPageActions } from "./floor-rail-sheets-panel";
import type { PageLocationValues } from "./page-location-dialog";
import { FloorRail } from "./floor-rail";
import { useFormValues } from "./form-fields/form-values-store";
import { useSheetPageActions } from "./use-sheet-page-actions";
import { reloadViewerFitted } from "./viewer-session";
import { publishCanvasPageActions } from "./canvas-page-actions";

type FloorRailProps = Parameters<typeof FloorRail>[0];

/** The rail's page menu and drag, inside the undo list's provider. */
export function FloorRailWithPageActions({
  pageActionsInput,
  pageLocations,
  onPageLocationSaved,
  ...railProps
}: FloorRailProps & {
  pageActionsInput: Parameters<typeof useSheetPageActions>[0];
  /** Present only when the `suite` flag is on (KAL-587). */
  pageLocations?: PageLocationRecord[];
  onPageLocationSaved: (page: PageLocationRecord) => void;
}) {
  const { walkthroughId } = pageActionsInput;
  const onPageCopied = useCallback(
    () => dispatchWalkthroughEvent("walkthrough.content.reload", { walkthroughId }),
    [walkthroughId],
  );
  // The page order takes a page's lines from the same database change that
  // brought form values, so one answer says both (KAL-1001).
  const templatePages = useFormValues(walkthroughId, pageActionsInput.enabled).ready;
  const basePageActions = useSheetPageActions({ ...pageActionsInput, onPageCopied, templatePages });
  const locatedPageActions = usePageLocationActions(
    walkthroughId,
    basePageActions,
    pageLocations,
    onPageCopied,
    onPageLocationSaved,
  );
  // A new drawing version changes the page's file, which the open viewer
  // loaded at start, so the page reloads with it (KAL-600), fitted afresh
  // because the new file may be a different size.
  const pageActions = useMemo<SheetPageActions | undefined>(
    () =>
      locatedPageActions && {
        ...locatedPageActions,
        // A no-account file has one version: the file on this device.
        ...(isDeviceWalkthrough(walkthroughId)
          ? {}
          : { drawingVersions: { walkthroughId, onRevised: () => reloadViewerFitted(walkthroughId) } }),
      },
    [locatedPageActions, walkthroughId],
  );
  useEffect(
    () => publishCanvasPageActions(walkthroughId, pageActions),
    [pageActions, walkthroughId],
  );
  return <FloorRail {...railProps} pageActions={pageActions} />;
}

/** Adds the page Building, Wing and Floor editor when the suite flag is on. */
function usePageLocationActions(
  walkthroughId: string,
  pageActions: SheetPageActions | undefined,
  pageLocations: PageLocationRecord[] | undefined,
  onSaved: () => void,
  remember: (page: PageLocationRecord) => void,
): SheetPageActions | undefined {
  return useMemo(() => {
    if (!pageActions || !pageLocations) return pageActions;
    const known = new Map<string, PageLocationValues>(
      pageLocations.map((page) => [
        pageOrderKey(page),
        { building: page.building, wing: page.wing, floorLabel: page.floorLabel },
      ]),
    );
    return {
      ...pageActions,
      pageLocationFor: (key) => known.get(key) ?? null,
      onSavePageLocation: async (key, values) => {
        const [floorId, rawIndex] = key.split(":");
        const pageIndex = Number(rawIndex);
        if (!floorId || !Number.isSafeInteger(pageIndex)) {
          return { ok: false, reason: "Page not found." };
        }
        const result = await orUnreachable(savePageLocationAction({
          walkthroughId,
          floorId,
          pageIndex,
          ...values,
        }));
        if (!result.ok) return result;
        remember({ floorId, pageIndex, ...result.location });
        // Nodes on the page now carry the new values; reload to show them.
        onSaved();
        return { ok: true };
      },
    };
  }, [onSaved, pageActions, pageLocations, remember, walkthroughId]);
}
