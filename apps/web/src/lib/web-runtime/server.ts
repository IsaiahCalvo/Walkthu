import {
  getRequestContext,
  parseCookieHeader,
  serializeCookie,
  type CookieOptions,
} from "./request-context";

class MutableCookieBag {
  private map: Map<string, string>;
  private onSet?: (name: string, value: string, options?: CookieOptions) => void;

  constructor(
    initial: Map<string, string>,
    onSet?: (name: string, value: string, options?: CookieOptions) => void,
  ) {
    this.map = initial;
    this.onSet = onSet;
  }

  get(name: string): { name: string; value: string } | undefined {
    const value = this.map.get(name);
    return value === undefined ? undefined : { name, value };
  }

  getAll(): Array<{ name: string; value: string }> {
    return Array.from(this.map.entries()).map(([name, value]) => ({
      name,
      value,
    }));
  }

  has(name: string): boolean {
    return this.map.has(name);
  }

  set(
    nameOrEntry: string | { name: string; value: string } & CookieOptions,
    value?: string,
    options?: CookieOptions,
  ) {
    if (typeof nameOrEntry === "object") {
      const { name, value: val, ...rest } = nameOrEntry;
      this.map.set(name, val);
      this.onSet?.(name, val, rest);
      return this;
    }
    const val = value ?? "";
    this.map.set(nameOrEntry, val);
    this.onSet?.(nameOrEntry, val, options);
    return this;
  }

  delete(name: string) {
    this.map.delete(name);
    this.onSet?.(name, "", { maxAge: 0, path: "/" });
    return true;
  }
}

export class WebURL extends URL {
  clone(): WebURL {
    return new WebURL(this.href);
  }
}

export class NextRequest extends Request {
  readonly nextUrl: WebURL;
  readonly cookies: MutableCookieBag;

  constructor(input: RequestInfo | URL, init?: RequestInit) {
    super(input, init);
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    this.nextUrl = new WebURL(urlStr, "http://localhost");
    const cookieMap = parseCookieHeader(this.headers.get("cookie"));
    this.cookies = new MutableCookieBag(cookieMap);
  }
}

export class NextResponse extends Response {
  readonly cookies: MutableCookieBag;

  constructor(body?: BodyInit | null, init?: ResponseInit) {
    super(body, init);
    const cookieMap = new Map<string, string>();
    this.cookies = new MutableCookieBag(cookieMap, (name, value, options) => {
      this.headers.append("set-cookie", serializeCookie(name, value, options));
    });
  }

  static override json(data: unknown, init?: ResponseInit): NextResponse {
    const headers = new Headers(init?.headers);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json; charset=utf-8");
    }
    return new NextResponse(JSON.stringify(data), {
      ...init,
      headers,
    });
  }

  static override redirect(url: string | URL, init?: number | ResponseInit): NextResponse {
    const status = typeof init === "number" ? init : (init?.status ?? 307);
    const headers = new Headers(typeof init === "number" ? undefined : init?.headers);
    headers.set("location", typeof url === "string" ? url : url.toString());
    return new NextResponse(null, {
      ...(typeof init === "number" ? {} : init),
      status,
      headers,
    });
  }

  static next(init?: ResponseInit & { request?: { headers?: Headers } }): NextResponse {
    const headers = new Headers(init?.headers);
    headers.set("x-middleware-next", "1");
    return new NextResponse(null, {
      status: init?.status ?? 200,
      headers,
    });
  }

  static rewrite(destination: string | URL, init?: ResponseInit): NextResponse {
    const headers = new Headers(init?.headers);
    headers.set(
      "x-middleware-rewrite",
      typeof destination === "string" ? destination : destination.toString(),
    );
    return new NextResponse(null, {
      status: init?.status ?? 200,
      headers,
    });
  }
}

export function after(task: () => unknown | Promise<unknown>): void {
  const ctx = getRequestContext();
  const promise = Promise.resolve().then(() => task()).catch((err) => {
    console.warn("[web-runtime:after] background task failed", err);
  });
  if (ctx?.waitUntil) {
    ctx.waitUntil(promise);
  }
}

export async function connection(): Promise<void> {
  return;
}
