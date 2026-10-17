"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";

import type { PageOrderReference } from "@/lib/page-order";
const EMPTY_STATE = {
  positions: null as ReadonlyMap<string, number> | null,
  order: [] as PageOrderReference[],
  pending: false,
};
const PageOrderDisplayContext = createContext(EMPTY_STATE);

export function PageOrderDisplayProvider({
  keys,
  enabled,
  order,
  pending,
  children,
}: {
  keys: string[];
  enabled: boolean;
  order: PageOrderReference[];
  pending: boolean;
  children: ReactNode;
}) {
  const positions = useMemo(
    () => (enabled ? new Map(keys.map((key, index) => [key, index])) : null),
    [enabled, keys],
  );
  const value = useMemo(
    () => ({ positions, order, pending }),
    [positions, order, pending],
  );
  return (
    <PageOrderDisplayContext value={value}>{children}</PageOrderDisplayContext>
  );
}

export function usePageOrderDisplay() {
  return useContext(PageOrderDisplayContext).positions;
}

export function usePageOrderForExport() {
  return useContext(PageOrderDisplayContext);
}
