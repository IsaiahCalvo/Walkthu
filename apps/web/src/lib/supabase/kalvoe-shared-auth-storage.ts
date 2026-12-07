import { createChunks, stringFromBase64URL, type CookieOptions } from "@supabase/ssr";

export const SHARED_AUTH_KEY = "kv_sb_auth";
export const SHARED_ISSUER = "cvamwtpsuvxvjdnotbeg.supabase.co";
const AUTH_COOKIE_OPTIONS = {
  domain: ".kalvoe.com",
  path: "/",
  maxAge: 34_560_000,
  sameSite: "lax",
  secure: true,
} as const;
const GUEST_AUTH_KEY = "wt_guest_auth";
const PREVIEW_SIGNED_OUT = "wt_preview_signed_out";
const names = [SHARED_AUTH_KEY, ...Array.from({ length: 16 }, (_, i) => `${SHARED_AUTH_KEY}.${i}`)];
type CookieEntry = { name: string; value: string };
type CookieWrite = CookieEntry & { options: CookieOptions };

export function isKalvoeHost(host: string) {
  return host === "kalvoe.com" || host.endsWith(".kalvoe.com");
}

export function supabaseAuthKey(url: string) {
  return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
}

export function usesSharedAuth(url: string, host: string) {
  return new URL(url).hostname === SHARED_ISSUER && isKalvoeHost(host);
}

function readCookies(header: string) {
  return new Map(header.split(/;\s*/).map((part) => {
    const index = part.indexOf("=");
    return [part.slice(0, index), part.slice(index + 1)];
  }));
}

export function readSharedAuth(header: string) {
  const cookies = readCookies(header);
  const parts: string[] = [];
  for (const name of names.slice(1)) {
    const part = cookies.get(name);
    if (!part) break;
    parts.push(part);
  }
  // Other suite apps may split inside a URI escape, so join before decoding.
  try {
    return decodeURIComponent(parts.join("") || cookies.get(SHARED_AUTH_KEY) || "") || null;
  } catch {
    return null;
  }
}

function sharedAccount(header: string) {
  const value = rawAuthValue(readSharedAuth(header));
  try {
    const id = JSON.parse(value ?? "null")?.user?.id;
    return typeof id === "string" ? id : value;
  } catch {
    return value;
  }
}

export function watchSharedAccount(refresh: () => void) {
  const account = sharedAccount(document.cookie);
  let refreshing = false;
  const check = () => {
    if (refreshing || document.visibilityState === "hidden") return;
    if (sharedAccount(document.cookie) === account) return;
    refreshing = true;
    refresh();
  };
  window.addEventListener("focus", check);
  document.addEventListener("visibilitychange", check);
  return () => {
    window.removeEventListener("focus", check);
    document.removeEventListener("visibilitychange", check);
  };
}

export function sharedAuthWrites(value: string | null): CookieWrite[] {
  const chunks: string[] = [];
  let chunk = "";
  let size = 0;
  for (const character of value ?? "") {
    const encodedSize = encodeURIComponent(character).length;
    if (size + encodedSize > 3000) {
      chunks.push(chunk);
      chunk = "";
      size = 0;
    }
    chunk += character;
    size += encodedSize;
  }
  if (chunk) chunks.push(chunk);
  if (chunks.length > 16) throw new Error("Kal Voe session exceeds the cookie size limit.");
  return names.map((name, index) => ({
    name,
    value: chunks[index - 1] ?? "",
    options: { ...AUTH_COOKIE_OPTIONS, maxAge: chunks[index - 1] ? AUTH_COOKIE_OPTIONS.maxAge : 0 },
  }));
}

export function readLegacyCookie(entries: CookieEntry[], key: string) {
  const cookies = new Map(entries.map(({ name, value }) => [name, value]));
  if (cookies.has(key)) return cookies.get(key) || null;
  let result = "";
  for (let i = 0; cookies.get(`${key}.${i}`); i++) result += cookies.get(`${key}.${i}`);
  return result || null;
}

export function expandSharedWrites(writes: CookieWrite[], legacy: CookieEntry[], legacyKey: string) {
  const session = writes.filter(({ name }) => names.includes(name));
  if (!session.length) return writes;
  const value = rawAuthValue(readLegacyCookie(session.filter(({ value }) => value !== ""), SHARED_AUTH_KEY));
  const passthrough = writes.filter(({ name }) => !names.includes(name));
  const guestCookies = legacy.filter(({ name }) => name === GUEST_AUTH_KEY || name.startsWith(`${GUEST_AUTH_KEY}.`));
  const isGuest = isGuestSession(value);
  const guestChunks = isGuest && value ? createChunks(GUEST_AUTH_KEY, value) : [];
  const guestChanges = [
    ...guestCookies.filter(({ name }) => !guestChunks.some((chunk) => chunk.name === name))
      .map(({ name }) => ({ name, value: "", options: { path: "/", maxAge: 0 } })),
    ...guestChunks.map((chunk) => ({ ...chunk, options: { path: "/", secure: true, maxAge: AUTH_COOKIE_OPTIONS.maxAge } })),
  ];
  return [
    ...passthrough,
    ...guestChanges,
    ...(isGuest ? [] : sharedAuthWrites(value)),
    ...legacy.filter(({ name }) => name === legacyKey || name.startsWith(`${legacyKey}.`))
      .map(({ name }) => ({ name, value: "", options: { path: "/", maxAge: 0 } })),
  ];
}

function isGuestSession(value: string | null) {
  try {
    return JSON.parse(value ?? "null")?.user?.is_anonymous === true;
  } catch {
    return false;
  }
}

function rawAuthValue(value: string | null) {
  if (!value?.startsWith("base64-")) return value;
  try {
    return stringFromBase64URL(value.slice("base64-".length));
  } catch {
    return null;
  }
}

function writeBrowserCookie({ name, value, options }: CookieWrite) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${options.maxAge ?? AUTH_COOKIE_OPTIONS.maxAge}; SameSite=Lax${options.domain ? "; Domain=.kalvoe.com" : ""}${options.secure ? "; Secure" : ""}`;
}

// A server sign-out cannot clear preview localStorage until the browser runs.
function previewSignOutWrite(writes: CookieWrite[], key: string): CookieWrite[] {
  const session = writes.filter(({ name }) => name === key || name.startsWith(`${key}.`));
  if (!session.length) return [];
  const active = session.some(({ value }) => value !== "");
  return [{
    name: PREVIEW_SIGNED_OUT,
    value: active ? "" : "1",
    options: { path: "/", maxAge: active ? 0 : AUTH_COOKIE_OPTIONS.maxAge },
  }];
}

export function browserAuthCookies(url: string) {
  const legacyKey = supabaseAuthKey(url);
  const shared = usesSharedAuth(url, window.location.hostname);
  const key = shared ? SHARED_AUTH_KEY : legacyKey;
  const suiteIssuer = new URL(url).hostname === SHARED_ISSUER;
  function entries() {
    return Array.from(readCookies(document.cookie), ([name, value]) => {
      try {
        return { name, value: decodeURIComponent(value) };
      } catch {
        return { name, value: "" };
      }
    }).filter(({ name }) => name);
  }
  function readLocal() {
    try {
      return (suiteIssuer ? localStorage.getItem(SHARED_AUTH_KEY) : null) ?? localStorage.getItem(legacyKey);
    } catch {
      return null;
    }
  }
  function clearLocal() {
    try {
      localStorage.removeItem(legacyKey);
      if (suiteIssuer) localStorage.removeItem(SHARED_AUTH_KEY);
    } catch {
      // Some browser settings disable local storage.
    }
  }
  function keepPreviewSession(value: string | null) {
    if (!suiteIssuer || shared || !value) return;
    try {
      localStorage.setItem(SHARED_AUTH_KEY, value);
      localStorage.removeItem(legacyKey);
    } catch {
      // The host cookie still carries the session for server requests.
    }
  }
  return {
    getAll() {
      const cookies = entries();
      const existing = shared
        ? readSharedAuth(document.cookie) ?? readLegacyCookie(cookies, GUEST_AUTH_KEY)
        : readLegacyCookie(cookies, key);
      if (existing) {
        if (!shared) {
          keepPreviewSession(rawAuthValue(existing));
          return cookies;
        }
        clearLocal();
        for (const { name } of cookies) {
          if (name === legacyKey || name.startsWith(`${legacyKey}.`)) {
            writeBrowserCookie({ name, value: "", options: { maxAge: 0 } });
          }
        }
        return [...cookies.filter(({ name }) => !names.includes(name)), { name: key, value: existing }];
      }
      if (!shared && cookies.some(({ name }) => name === PREVIEW_SIGNED_OUT)) {
        clearLocal();
        return cookies;
      }
      const legacy = rawAuthValue((shared ? readLegacyCookie(cookies, legacyKey) : null) ?? readLocal());
      if (!legacy) return cookies;
      const writes = shared
        ? expandSharedWrites([{ name: key, value: legacy, options: {} }], cookies, legacyKey)
        : createChunks(key, legacy).map((entry) => ({ ...entry, options: {} }));
      writes.forEach(writeBrowserCookie);
      clearLocal();
      keepPreviewSession(legacy);
      return shared ? [...entries().filter(({ name }) => !names.includes(name)), { name: key, value: legacy }] : entries();
    },
    setAll(writes: CookieWrite[]) {
      const cookies = entries();
      const changes = shared ? expandSharedWrites(writes, cookies, legacyKey) :
        suiteIssuer ? [...writes, ...previewSignOutWrite(writes, key)] : writes;
      changes.forEach(writeBrowserCookie);
      if (writes.some(({ name }) => name === key || name.startsWith(`${key}.`))) {
        clearLocal();
        if (!shared) keepPreviewSession(rawAuthValue(readLegacyCookie(entries(), key)));
      }
    },
  };
}

export function sharedServerCookies(url: string, host: string, header: string) {
  if (new URL(url).hostname !== SHARED_ISSUER) return null;
  const legacyKey = supabaseAuthKey(url);
  if (!isKalvoeHost(host)) {
    return {
      config: {},
      read: (entries: CookieEntry[]) => entries,
      write: (writes: CookieWrite[]) => [...writes, ...previewSignOutWrite(writes, legacyKey)],
    };
  }
  let updated: string | null | undefined;
  return {
    config: {
      cookieEncoding: "raw",
      cookieOptions: { name: SHARED_AUTH_KEY },
    } as const,
    read(entries: CookieEntry[]) {
      const value = updated === undefined
        ? rawAuthValue(readSharedAuth(header) ?? readLegacyCookie(entries, SHARED_AUTH_KEY) ??
          readLegacyCookie(entries, GUEST_AUTH_KEY) ?? readLegacyCookie(entries, legacyKey))
        : updated;
      const others = entries.filter(({ name }) => !names.includes(name));
      return value ? [...others, { name: SHARED_AUTH_KEY, value }] : others;
    },
    write(writes: CookieWrite[], entries: CookieEntry[]) {
      const session = writes.filter(({ name }) => names.includes(name));
      if (session.length) updated = rawAuthValue(readLegacyCookie(session.filter(({ value }) => value !== ""), SHARED_AUTH_KEY));
      return expandSharedWrites(writes, entries, legacyKey);
    },
  };
}
