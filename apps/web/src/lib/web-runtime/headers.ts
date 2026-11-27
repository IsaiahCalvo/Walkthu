import { getRequestContext, type CookieOptions } from "./request-context";

export type CookieEntry = {
  name: string;
  value: string;
};

export type RequestCookieStore = {
  get(name: string): CookieEntry | undefined;
  getAll(): CookieEntry[];
  has(name: string): boolean;
  set(name: string, value: string, options?: CookieOptions): void;
  delete(name: string): void;
};

export async function cookies(): Promise<RequestCookieStore> {
  const ctx = getRequestContext();
  const reqCookies = ctx?.requestCookies ?? new Map<string, string>();
  const resCookies = ctx?.responseCookies ?? new Map();

  const store: RequestCookieStore = {
    get(name: string) {
      if (resCookies.has(name)) {
        const entry = resCookies.get(name)!;
        return entry.options?.maxAge === 0
          ? undefined
          : { name, value: entry.value };
      }
      const value = reqCookies.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll() {
      const merged = new Map(reqCookies);
      for (const [name, entry] of resCookies.entries()) {
        if (entry.options?.maxAge === 0) merged.delete(name);
        else merged.set(name, entry.value);
      }
      return Array.from(merged.entries()).map(([name, value]) => ({
        name,
        value,
      }));
    },
    has(name: string) {
      return store.get(name) !== undefined;
    },
    set(name: string, value: string, options?: CookieOptions) {
      resCookies.set(name, { name, value, options });
      reqCookies.set(name, value);
    },
    delete(name: string) {
      resCookies.set(name, { name, value: "", options: { maxAge: 0, path: "/" } });
      reqCookies.delete(name);
    },
  };
  return store;
}

export async function headers(): Promise<Headers> {
  const ctx = getRequestContext();
  return ctx?.request.headers ?? new Headers();
}
