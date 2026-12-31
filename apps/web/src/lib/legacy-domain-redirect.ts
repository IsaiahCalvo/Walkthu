const CANONICAL_ORIGIN = "https://walkthru.kalvoe.com";
// The first Vercel address is one of them (KAL-1057): its sign-in reached no other app.
const LEGACY_HOSTS = ["walkthru.tools", "www.walkthru.tools", "walkthrough-ashen.vercel.app"];
const AUTH_PARAMS = ["code", "state", "error", "token", "token_hash", "access_token", "refresh_token"];

function hasAuthParams(params: URLSearchParams): boolean {
  return AUTH_PARAMS.some((param) => params.has(param));
}

function isPathOrChild(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

// Plain /auth moves to the canonical host, where the shared Kal Voe sign-in
// cookie lives. Its children (/auth/callback, /auth/confirm) and any URL that
// carries sign-in tokens stay, because the tokens were issued for this host.
function isEligible(url: URL): boolean {
  return (
    LEGACY_HOSTS.includes(url.hostname) &&
    !url.pathname.startsWith("/auth/") &&
    !isPathOrChild(url.pathname, "/.well-known") &&
    !hasAuthParams(url.searchParams)
  );
}

// The browser forwards the page itself (redirectLegacySpa), so the legacy host
// must serve the page its own scripts first, along with /api and the
// manifest. Redirecting those to another origin breaks them, because the CSP
// ('self' only) blocks the new origin and the page stays blank.
const SAME_SITE_FOLDERS = ["/api", "/assets", "/cmaps", "/standard_fonts", "/storage", "/wasm"];

function isSameSiteSubresource(pathname: string): boolean {
  return SAME_SITE_FOLDERS.some((folder) => isPathOrChild(pathname, folder)) || pathname === "/manifest.webmanifest";
}

export function legacyDomainRedirect(method: string, url: URL): Response | null {
  if (method !== "GET" && method !== "HEAD") return null;
  if (!isEligible(url) || isSameSiteSubresource(url.pathname)) return null;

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
