"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type NodeToolbarSlot = {
  hasPickedNode: boolean;
  setHasPickedNode: (picked: boolean) => void;
  toolbarSlot: HTMLDivElement | null;
  setToolbarSlot: (slot: HTMLDivElement | null) => void;
  visibleTileLimit?: number;
};

const NodeToolbarContext = createContext<NodeToolbarSlot>({
  hasPickedNode: false,
  setHasPickedNode: () => {},
  toolbarSlot: null,
  setToolbarSlot: () => {},
});

export function NodeSelectionToolbarProvider({
  children,
  visibleTileLimit,
}: { children: ReactNode; visibleTileLimit?: number }) {
  const [hasPickedNode, setHasPickedNode] = useState(false);
  const [toolbarSlot, setToolbarSlot] = useState<HTMLDivElement | null>(null);
  const value = useMemo(
    () => ({ hasPickedNode, setHasPickedNode, toolbarSlot, setToolbarSlot, visibleTileLimit }),
    [hasPickedNode, toolbarSlot, visibleTileLimit],
  );
  return <NodeToolbarContext.Provider value={value}>{children}</NodeToolbarContext.Provider>;
}

export function useNodeSelectionToolbar() {
  return useContext(NodeToolbarContext);
}
