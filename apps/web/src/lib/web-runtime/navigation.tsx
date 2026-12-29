"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";

export class RedirectSignal extends Error {
  readonly url: string;
  readonly digest: string;

  constructor(url: string) {
    super(`NEXT_REDIRECT:${url}`);
    this.name = "RedirectSignal";
    this.url = url;
    this.digest = `NEXT_REDIRECT;replace;${url};307;`;
  }
}

export class NotFoundSignal extends Error {
  readonly digest = "NEXT_HTTP_ERROR_FALLBACK;404";

  constructor() {
    super("NEXT_NOT_FOUND");
    this.name = "NotFoundSignal";
  }
}

export function isRedirectSignal(error: unknown): error is RedirectSignal {
  return (
    error instanceof RedirectSignal ||
    (typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof (error as { digest?: unknown }).digest === "string" &&
      (error as { digest: string }).digest.startsWith("NEXT_REDIRECT"))
  );
}

export function isNotFoundSignal(error: unknown): error is NotFoundSignal {
  return (
    error instanceof NotFoundSignal ||
    (typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      (error as { digest?: unknown }).digest === "NEXT_HTTP_ERROR_FALLBACK;404")
  );
}

export function redirect(url: string): never {
  if (typeof window !== "undefined") {
    if (/^https?:\/\//i.test(url)) {
      window.location.assign(url);
    } else {
      navigateTo(url, { replace: true });
    }
  }
  throw new RedirectSignal(url);
}

export function notFound(): never {
  throw new NotFoundSignal();
}

export type RouterLocation = {
  pathname: string;
  search: string;
  hash: string;
  refreshNonce: number;
};

type RouterContextValue = {
  location: RouterLocation;
  navigate: (href: string, options?: { replace?: boolean }) => void;
  refresh: () => void;
};

export const SPA_NAV_EVENT = "walkthru:spa-navigate";
const REFRESH_EVENT = "walkthru:spa-refresh";

export type SpaNavEventDetail = {
  source?: "tab-shell";
};

export function syncRouterLocation(source?: SpaNavEventDetail["source"]) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<SpaNavEventDetail>(SPA_NAV_EVENT, {
      detail: source ? { source } : undefined,
    }),
  );
}

export function readWindowLocation(): RouterLocation {
  if (typeof window === "undefined") {
    return { pathname: "/", search: "", hash: "", refreshNonce: 0 };
  }
  return {
    pathname: window.location.pathname || "/",
    search: window.location.search || "",
    hash: window.location.hash || "",
    refreshNonce: 0,
  };
}

export function navigateTo(href: string, options?: { replace?: boolean }) {
  if (typeof window === "undefined") return;
  if (/^https?:\/\//i.test(href)) {
    window.location.assign(href);
    return;
  }
  const url = new URL(href, window.location.origin);
  if (url.origin !== window.location.origin) {
    window.location.assign(url.href);
    return;
  }
  const target = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (target !== current) {
    if (options?.replace) {
      window.history.replaceState(null, "", target);
    } else {
      window.history.pushState(null, "", target);
    }
  }
  syncRouterLocation();
}

export function triggerRouterRefresh() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REFRESH_EVENT));
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function SpaRouterProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<RouterLocation>(() => readWindowLocation());

  useEffect(() => {
    const sync = () => {
      setLocation((prev) => {
        const pathname = window.location.pathname || "/";
        const search = window.location.search || "";
        const hash = window.location.hash || "";
        // A back that stays on the same address (a phone sheet or menu taking
        // its own history entry off, lib/back-layer.ts) is not a navigation.
        // A new location object here re-ran every effect that hangs on the
        // router and rebuilt the /try viewer on each close.
        if (prev.pathname === pathname && prev.search === search && prev.hash === hash) return prev;
        return { pathname, search, hash, refreshNonce: prev.refreshNonce };
      });
    };
    const refresh = () => {
      setLocation((prev) => ({
        pathname: window.location.pathname || "/",
        search: window.location.search || "",
        hash: window.location.hash || "",
        refreshNonce: prev.refreshNonce + 1,
      }));
    };
    window.addEventListener("popstate", sync);
    window.addEventListener(SPA_NAV_EVENT, sync);
    window.addEventListener(REFRESH_EVENT, refresh);
    // A page that moves on in its own first effect (/settings) did so before
    // this one could hear it, and stood at "Loading…" for good.
    sync();
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener(SPA_NAV_EVENT, sync);
      window.removeEventListener(REFRESH_EVENT, refresh);
    };
  }, []);

  const value = useMemo<RouterContextValue>(
    () => ({
      location,
      navigate: navigateTo,
      refresh: triggerRouterRefresh,
    }),
    [location],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouterLocation(): RouterLocation {
  const ctx = useContext(RouterContext);
  return ctx?.location ?? readWindowLocation();
}

export function usePathname(): string {
  return useRouterLocation().pathname;
}

export function useSearchParams(): URLSearchParams {
  const { search } = useRouterLocation();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  // The context's navigate and refresh never change. Keyed on the whole
  // context, the router was new on every address change and re-ran every
  // effect that lists it.
  const navigate = ctx?.navigate ?? navigateTo;
  const refresh = ctx?.refresh ?? triggerRouterRefresh;
  return useMemo(
    () => ({
      push: (href: string, _options?: { scroll?: boolean }) => navigate(href),
      replace: (href: string, _options?: { scroll?: boolean }) => navigate(href, { replace: true }),
      back: () => {
        if (typeof window !== "undefined") window.history.back();
      },
      forward: () => {
        if (typeof window !== "undefined") window.history.forward();
      },
      refresh: () => refresh(),
      prefetch: () => Promise.resolve(),
    }),
    [navigate, refresh],
  );
}
