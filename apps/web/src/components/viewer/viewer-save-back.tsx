"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { FloorRecord } from "@/lib/walkthroughs";
import { useFloorSaveBack, type FloorSaveBack } from "./use-floor-save-back";
import { useNodeSheetSync, type NodeSheetSync } from "./use-node-sheet-sync";
import { useIsDeviceFile, useViewerMode } from "./viewer-mode";

/**
 * Saving the plan back to OneDrive and keeping the Excel node list in step
 * run on their own timers while a walk is open. They live with the viewer,
 * mounted exactly once, never inside the Share menu: on a phone that menu
 * sits in the left rail's foot, and a menu that is not drawn (a walk with no
 * pages yet, a desk layout switching to a phone one) must not stop them or
 * start a second copy. The Share menu reads them from here.
 */
export type ViewerSaveBack = { saveBack: FloorSaveBack; sheet: NodeSheetSync };

const ViewerSaveBackContext = createContext<ViewerSaveBack | null>(null);

export function ViewerSaveBackProvider({
  walkthroughId,
  title,
  floors,
  activeFloorId,
  children,
}: {
  walkthroughId: string;
  title: string;
  floors: ReadonlyArray<FloorRecord>;
  activeFloorId: string | null;
  children: ReactNode;
}) {
  const deviceFile = useIsDeviceFile();
  const { mode } = useViewerMode();
  // The Share menu, which shows what these need, is there only to edit.
  const enabled = !deviceFile && mode !== "readonly";
  const saveBack = useFloorSaveBack({ walkthroughId, floors, activeFloorId, title, enabled });
  const sheet = useNodeSheetSync({ walkthroughId, enabled });
  return (
    <ViewerSaveBackContext.Provider value={{ saveBack, sheet }}>{children}</ViewerSaveBackContext.Provider>
  );
}

/** The viewer's save-back and Excel sync, or null outside a viewer. */
export function useViewerSaveBack(): ViewerSaveBack | null {
  return useContext(ViewerSaveBackContext);
}
