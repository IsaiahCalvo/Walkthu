import { legacyDomainRedirect } from "../src/lib/legacy-domain-redirect";
import { SECURITY_HEADERS, isTeamsRoute, teamsContentSecurityPolicy } from "../src/lib/security-headers";
import { handleServerRequest, isServerHandledPath } from "../src/server/api-router";

type PagesFunctionContext = {
  request: Request;
  env: Record<string, unknown>;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
};

function withSecurityHeaders(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  for (const { key, value } of SECURITY_HEADERS) {
    if (key === "Content-Security-Policy") {
      const policy = headers.get(key) ?? value;
      headers.set(key, isTeamsRoute(pathname)
        ? teamsContentSecurityPolicy(policy)
        : policy.replace(/frame-ancestors[^;]*/, "frame-ancestors 'none'"));
    } else if (key === "X-Frame-Options") {
      if (isTeamsRoute(pathname)) headers.delete(key);
      else headers.set(key, value);
    } else if (!headers.has(key)) headers.set(key, value);
  }
  if (pathname === "/guest" || pathname === "/guest/") headers.set("Referrer-Policy", "no-referrer");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const url = new URL(context.request.url);
  const redirect = legacyDomainRedirect(context.request.method, url);
  if (redirect) return withSecurityHeaders(redirect, url.pathname);

  if (isServerHandledPath(url.pathname)) {
    const serverRes = await handleServerRequest(context.request, {
      env: context.env,
      waitUntil: (promise) => context.waitUntil(promise),
    });
    if (serverRes) {
      return withSecurityHeaders(serverRes, url.pathname);
    }
  }

  // Static assets and SPA fallback (Cloudflare Pages serves dist/index.html
  // for non-file routes automatically).
  const assetRes = await context.next();
  const hashed = url.pathname.startsWith("/assets/");
  const pdfData = ["/cmaps/", "/standard_fonts/", "/wasm/"].some((folder) => url.pathname.startsWith(folder));
  if (hashed || pdfData) {
    if ((!assetRes.ok && assetRes.status !== 304) || assetRes.headers.get("Content-Type")?.includes("text/html")) {
      return withSecurityHeaders(new Response(null, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      }), url.pathname);
    }
    if (hashed) {
      const headers = new Headers(assetRes.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      return withSecurityHeaders(new Response(assetRes.body, {
        status: assetRes.status,
        headers,
      }), url.pathname);
    }
  }
  return withSecurityHeaders(assetRes, url.pathname);
}
