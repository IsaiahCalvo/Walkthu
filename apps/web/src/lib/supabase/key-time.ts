// When a sign-in key runs out, by the key itself.
//
// The browser saves that time beside the key, by its own clock (signInClock.js),
// and that clock can be wrong. The server's clock is right, so it reads the time
// inside the key: else it would send a finished key, or renew a good one on
// every request.
type Storage = { getItem(key: string): unknown };

function keyEnds(token: unknown): number | null {
  if (typeof token !== "string") return null;
  try {
    const body = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const exp = (JSON.parse(atob(body)) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp : null;
  } catch {
    return null;
  }
}

export function sessionWithKeyTime(saved: unknown): unknown {
  if (typeof saved !== "string") return saved;
  try {
    const session = JSON.parse(saved) as { access_token?: unknown; expires_at?: unknown } | null;
    const ends = keyEnds(session?.access_token);
    if (!session || ends === null || session.expires_at === ends) return saved;
    return JSON.stringify({ ...session, expires_at: ends });
  } catch {
    return saved;
  }
}

/** Makes the server's auth client read each saved session by its key's own time. */
export function withKeyTime<T extends object>(auth: T): T {
  const storage = (auth as { storage?: Storage }).storage;
  if (typeof storage?.getItem !== "function") return auth;
  const getItem = storage.getItem.bind(storage);
  storage.getItem = async (key) => sessionWithKeyTime(await getItem(key));
  return auth;
}
