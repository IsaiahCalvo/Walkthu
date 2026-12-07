import { legacyDomainRedirect } from "../src/lib/legacy-domain-redirect";
import { SECURITY_HEADERS } from "../src/lib/security-headers";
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
    if (!headers.has(key)) headers.set(key, value);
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
  return withSecurityHeaders(assetRes, url.pathname);
}
