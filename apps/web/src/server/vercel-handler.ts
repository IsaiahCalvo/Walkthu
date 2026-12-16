import type { IncomingMessage, ServerResponse } from "node:http";
import { SECURITY_HEADERS } from "@/lib/security-headers";
import { handleServerRequest } from "./api-router";

const VERCEL_REQUEST_CONTEXT_SYMBOL = Symbol.for("@vercel/request-context");

type VercelRequestContextHolder = {
  get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined;
};

function getVercelWaitUntil(): ((promise: Promise<unknown>) => void) | undefined {
  const holder = (globalThis as Record<PropertyKey, unknown>)[
    VERCEL_REQUEST_CONTEXT_SYMBOL
  ] as VercelRequestContextHolder | undefined;
  const ctx = holder?.get?.();
  return typeof ctx?.waitUntil === "function"
    ? (promise) => ctx.waitUntil!(promise)
    : undefined;
}

export function withSecurityHeaders(response: Response): Response {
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

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return undefined;
  return raw.split(",")[0]?.trim() || undefined;
}

export async function nodeRequestToWebRequest(req: IncomingMessage): Promise<Request> {
  const proto = firstHeaderValue(req.headers["x-forwarded-proto"]) || "https";
  const host =
    firstHeaderValue(req.headers["x-forwarded-host"]) ||
    firstHeaderValue(req.headers.host) ||
    "localhost";
  const rawUrl = req.url || "/";
  const url = /^https?:\/\//i.test(rawUrl)
    ? rawUrl
    : new URL(rawUrl.startsWith("/") ? rawUrl : `/${rawUrl}`, `${proto}://${host}`).toString();

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else if (typeof value === "string") {
      headers.set(key, value);
    }
  }

  const method = (req.method || "GET").toUpperCase();
  let body: BodyInit | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : Buffer.from(chunk));
    }
    if (chunks.length > 0) {
      body = Buffer.concat(chunks);
    }
  }

  return new Request(url, { method, headers, body });
}

export async function writeWebResponseToNodeResponse(
  res: ServerResponse,
  webRes: Response,
  method = "GET",
): Promise<void> {
  res.statusCode = webRes.status;

  const setCookies =
    typeof webRes.headers.getSetCookie === "function"
      ? webRes.headers.getSetCookie()
      : [];
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") return;
    res.setHeader(key, value);
  });
  if (setCookies.length > 0) {
    res.setHeader("set-cookie", setCookies);
  }

  if (method.toUpperCase() === "HEAD" || !webRes.body) {
    res.end();
    return;
  }

  const reader = webRes.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
      }
    }
  } finally {
    reader.releaseLock();
  }
  res.end();
}

export function createVercelNodeHandler(options?: {
  handleRequest?: typeof handleServerRequest;
  getEnv?: () => Record<string, unknown>;
}) {
  const handle = options?.handleRequest ?? handleServerRequest;
  const getEnv = options?.getEnv ?? (() => process.env as Record<string, unknown>);

  return async function vercelNodeHandler(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const method = (req.method || "GET").toUpperCase();
    try {
      const webReq = await nodeRequestToWebRequest(req);
      // Work after the response (R2 copies, cleanup). Without the platform's
      // waitUntil the handler waits for it after the response has been sent,
      // so a frozen function can't cut a copy off halfway (KAL-944).
      const pending: Promise<unknown>[] = [];
      const serverRes = await handle(webReq, {
        env: getEnv(),
        waitUntil: (promise) => {
          const guarded = promise.catch((err) => {
            console.error("[vercel-api:waitUntil]", err);
          });
          const vercelWaitUntil = getVercelWaitUntil();
          if (vercelWaitUntil) vercelWaitUntil(guarded);
          else pending.push(guarded);
        },
      });

      const finalRes = withSecurityHeaders(
        serverRes ?? Response.json({ error: "Not found." }, { status: 404 }),
      );
      await writeWebResponseToNodeResponse(res, finalRes, method);
      if (pending.length > 0) await Promise.allSettled(pending);
    } catch (error) {
      console.error("[vercel-api-handler]", error);
      if (!res.headersSent) {
        const errorRes = withSecurityHeaders(
          Response.json({ error: "Internal server error." }, { status: 500 }),
        );
        await writeWebResponseToNodeResponse(res, errorRes, method);
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}

const vercelNodeHandler = createVercelNodeHandler();
export default vercelNodeHandler;
