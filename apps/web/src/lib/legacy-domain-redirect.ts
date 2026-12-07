const CANONICAL_ORIGIN = "https://walkthru.kalvoe.com";
const AUTH_PARAMS = ["code", "state", "error", "token", "token_hash", "access_token", "refresh_token"];

function hasAuthParams(params: URLSearchParams): boolean {
  return AUTH_PARAMS.some((param) => params.has(param));
}

function isPathOrChild(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function isEligible(url: URL): boolean {
  return (
    (url.hostname === "walkthru.tools" || url.hostname === "www.walkthru.tools") &&
    !isPathOrChild(url.pathname, "/auth") &&
    !isPathOrChild(url.pathname, "/.well-known") &&
    !hasAuthParams(url.searchParams)
  );
}

export function legacyDomainRedirect(method: string, url: URL): Response | null {
  if (method !== "GET" && method !== "HEAD") return null;
  if (!isEligible(url) || /^\/api\/stripe\/webhook\/?$/.test(url.pathname)) return null;

  return new Response(null, {
    status: 301,
    statusText: "Moved Permanently",
    headers: {
      Location: `${CANONICAL_ORIGIN}${url.pathname}${url.search}`,
      "Cache-Control": url.search ? "no-store" : "public, max-age=3600",
    },
  });
}

type SpaWindow = {
  self: object;
  top: object | null;
  navigator: Pick<Navigator, "onLine">;
  location: Pick<Location, "href" | "replace">;
  ReactNativeWebView?: unknown;
  Capacitor?: { isNativePlatform?: () => boolean };
};

export function redirectLegacySpa(browser: SpaWindow): boolean {
  if (
    browser.self !== browser.top ||
    browser.navigator.onLine === false ||
    browser.ReactNativeWebView ||
    browser.Capacitor?.isNativePlatform?.()
  ) return false;

  const url = new URL(browser.location.href);
  if (
    url.protocol !== "https:" ||
    !isEligible(url) ||
    isPathOrChild(url.pathname, "/api") ||
    hasAuthParams(new URLSearchParams(url.hash.slice(1).replace(/^\?/, "")))
  ) return false;

  browser.location.replace(`${CANONICAL_ORIGIN}${url.pathname}${url.search}${url.hash}`);
  return true;
}
