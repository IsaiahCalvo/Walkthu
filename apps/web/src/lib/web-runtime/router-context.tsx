"use client";

import React, { createContext, useContext, useMemo } from "react";

export type RouterLocation = {
  pathname: string;
  search: string;
  hash: string;
  refreshNonce: number;
};

export type RouterContextValue = {
  location: RouterLocation;
  navigate: (href: string, options?: { replace?: boolean }) => void;
  refresh: () => void;
};

export const RouterContext = createContext<RouterContextValue | null>(null);

const NOTHING = () => {};

/**
 * Home, kept behind an open walkthrough. Opening one from Home changes the
 * address without telling the router, but the first menu that closes gives its
 * history entry back, and the router then sees the walkthrough's address. Home
 * would turn into that walkthrough's own page behind the viewer and ask the
 * server for all of it again. `walkOpen` false: Home is on screen and goes by
 * the real address. It is one component either way, so Home stays the same
 * Home, in the same place in its list, from before the walk to after it.
 */
export function StaysHome({ walkOpen = true, children }: { walkOpen?: boolean; children: React.ReactNode }) {
  const ctx = useContext(RouterContext);
  const atHome = !ctx || !walkOpen || ctx.location.pathname === "/";
  const refreshNonce = ctx?.location.refreshNonce ?? 0;
  const navigate = ctx?.navigate ?? NOTHING;
  const refresh = ctx?.refresh ?? NOTHING;
  const value = useMemo<RouterContextValue>(
    () => ({ navigate, refresh, location: { pathname: "/", search: "", hash: "", refreshNonce } }),
    [navigate, refresh, refreshNonce],
  );
  return <RouterContext.Provider value={atHome ? ctx : value}>{children}</RouterContext.Provider>;
}
