import { AsyncLocalStorage } from "node:async_hooks";

export type CookieOptions = {
  maxAge?: number;
  expires?: Date | number;
  path?: string;
  domain?: string;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: "lax" | "strict" | "none" | boolean;
  priority?: "low" | "medium" | "high";
};

export type StoredCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

export type RequestContextStore = {
  request: Request;
  requestCookies: Map<string, string>;
  responseCookies: Map<string, StoredCookie>;
  waitUntil?: (promise: Promise<unknown>) => void;
  /** The sign-in service could not say who this is, so no one is signed out. */
  sessionCheckUnavailable?: boolean;
};

const storage = new AsyncLocalStorage<RequestContextStore>();

export function parseCookieHeader(header: string | null | undefined): Map<string, string> {
  const map = new Map<string, string>();
  if (!header) return map;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    const rawValue = part.slice(idx + 1).trim();
    try {
      map.set(name, decodeURIComponent(rawValue));
    } catch {
      map.set(name, rawValue);
    }
  }
  return map;
}

export function serializeCookie(
  name: string,
  value: string,
  options?: CookieOptions,
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`];
  if (options?.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (options?.expires !== undefined) {
    const date =
      options.expires instanceof Date
        ? options.expires
        : new Date(options.expires);
    parts.push(`Expires=${date.toUTCString()}`);
  }
  parts.push(`Path=${options?.path ?? "/"}`);
  if (options?.domain) parts.push(`Domain=${options.domain}`);
  if (options?.httpOnly) parts.push("HttpOnly");
  if (options?.secure) parts.push("Secure");
  if (options?.sameSite) {
    const val =
      options.sameSite === true
        ? "Strict"
        : options.sameSite.charAt(0).toUpperCase() + options.sameSite.slice(1);
    parts.push(`SameSite=${val}`);
  }
  return parts.join("; ");
}

export function applyRuntimeEnv(env?: Record<string, unknown>) {
  if (!env || typeof process === "undefined" || !process.env) return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string" && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function getRequestContext(): RequestContextStore | undefined {
  return storage.getStore();
}

export async function runWithRequestContext<T>(
  options: {
    request: Request;
    env?: Record<string, unknown>;
    waitUntil?: (promise: Promise<unknown>) => void;
  },
  fn: () => Promise<T> | T,
): Promise<{ result: T; setCookieHeaders: string[] }> {
  applyRuntimeEnv(options.env);
  const store: RequestContextStore = {
    request: options.request,
    requestCookies: parseCookieHeader(options.request.headers.get("cookie")),
    responseCookies: new Map(),
    waitUntil: options.waitUntil,
  };
  const result = await storage.run(store, fn);
  const setCookieHeaders = Array.from(store.responseCookies.values()).map(
    ({ name, value, options: cookieOpts }) =>
      serializeCookie(name, value, cookieOpts),
  );
  return { result, setCookieHeaders };
}
