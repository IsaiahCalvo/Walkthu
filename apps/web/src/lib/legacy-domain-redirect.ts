export function legacyDomainRedirect(method: string, url: URL): Response | null {
  if (method !== "GET" && method !== "HEAD") return null;

  const hostname = url.hostname.toLowerCase();
  if (hostname !== "walkthru.tools" && hostname !== "www.walkthru.tools") return null;
  if (url.pathname === "/api/stripe/webhook" || url.pathname.startsWith("/.well-known/")) {
    return null;
  }

  return new Response(null, {
    status: 301,
    statusText: "Moved Permanently",
    headers: {
      Location: `https://walkthru.kalvoe.com${url.pathname}${url.search}`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
