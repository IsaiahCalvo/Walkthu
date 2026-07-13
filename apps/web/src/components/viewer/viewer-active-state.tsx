"use client";

import { createContext, useContext } from "react";

export type ViewerActiveState = {
  walkthroughId: string | null;
  isActive: boolean;
};

const ViewerActiveStateContext = createContext<ViewerActiveState>({
  walkthroughId: null,
  isActive: false,
});

export const ViewerActiveStateProvider = ViewerActiveStateContext.Provider;

export function useViewerActiveState(): ViewerActiveState {
  return useContext(ViewerActiveStateContext);
}
