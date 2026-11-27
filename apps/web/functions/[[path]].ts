import { SECURITY_HEADERS } from "../src/lib/security-headers";
import { handleServerRequest, isServerHandledPath } from "../src/server/api-router";

type PagesFunctionContext = {
  request: Request;
  env: Record<string, unknown>;
  next: () => Promise<Response>;
  waitUntil: (promise: Promise<unknown>) => void;
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const { key, value } of SECURITY_HEADERS) {
    if (!headers.has(key)) headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function onRequest(context: PagesFunctionContext): Promise<Response> {
  const url = new URL(context.request.url);
  if (isServerHandledPath(url.pathname)) {
    const serverRes = await handleServerRequest(context.request, {
      env: context.env,
      waitUntil: (promise) => context.waitUntil(promise),
    });
    if (serverRes) {
      return withSecurityHeaders(serverRes);
    }
  }

  // Static assets and SPA fallback (Cloudflare Pages serves dist/index.html
  // for non-file routes automatically).
  const assetRes = await context.next();
  return withSecurityHeaders(assetRes);
}
