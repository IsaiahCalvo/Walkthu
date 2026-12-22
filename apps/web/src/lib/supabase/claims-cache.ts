import { getRequestContext } from "@/lib/web-runtime/request-context";

// Session checks on the server, without a Supabase Auth round trip per call.
//
// `auth.getClaims()` verifies the session's access token. With asymmetric JWT
// signing keys (ES256/RS256) supabase-js verifies it locally against the
// project's cached JWKS. With the legacy shared secret (HS256) it falls back
// to `GET /auth/v1/user`, one network round trip and one database read for
// every call. One page load or server action can call it two or three times
// (requireUser, then the walkthrough access check), and every request starts
// from zero.
//
// This keeps the answer for an access token that Supabase has already
// verified: concurrent checks of the same token share one verification, and a
// verified token is reused for a short time. Only a successful verification is
// kept, never longer than the token's own `exp`, and a token is looked up by
// its exact string, so nothing unverified is ever trusted. The cost is that a
// token revoked server-side (sign-out elsewhere, a deleted user) can keep
// working here for up to VERIFIED_TOKEN_TTL_MS; with asymmetric keys
// supabase-js itself trusts a token until its `exp`.
//
// Cloudflare Workers tie a promise to the request that made it. When that
// request is cut off (a walk closed while it loads), its check never leaves
// the shared list, and every later request on that isolate that waits on it
// is sent to /auth although the person is signed in. There, only checks within
// one request share a verification.

export const VERIFIED_TOKEN_TTL_MS = 30_000;
export const MAX_VERIFIED_TOKENS = 500;

type ClaimsAnswer = {
  data: { claims?: Record<string, unknown> | null } | null;
  error: unknown;
};

type SessionAnswer = {
  data: { session: { access_token?: string | null } | null } | null;
  error: unknown;
};

// Method syntax keeps this assignable from supabase-js's own auth client.
export type ClaimsAuth = {
  getClaims(jwt?: string, options?: never): Promise<unknown>;
  getSession(): Promise<unknown>;
};

type ClaimsCall = (jwt?: string, options?: unknown) => Promise<ClaimsAnswer>;

type Entry = { expiresAt: number; answer: ClaimsAnswer };

const verified = new Map<string, Entry>();
type Inflight = Map<string, Promise<ClaimsAnswer>>;
const sharedInflight: Inflight = new Map();
let inflightByRequest = new WeakMap<object, Inflight>();

function onCloudflareWorkers() {
  return (
    typeof navigator !== "undefined" &&
    navigator.userAgent === "Cloudflare-Workers"
  );
}

function inflightChecks(): Inflight {
  if (!onCloudflareWorkers()) return sharedInflight;
  const request = getRequestContext();
  if (!request) return new Map();
  let checks = inflightByRequest.get(request);
  if (!checks) {
    checks = new Map();
    inflightByRequest.set(request, checks);
  }
  return checks;
}

export function resetVerifiedTokenCache() {
  verified.clear();
  sharedInflight.clear();
  inflightByRequest = new WeakMap();
}

export function verifiedTokenCacheSize() {
  return verified.size;
}

function remember(token: string, answer: ClaimsAnswer, now: number) {
  const claims = answer.data?.claims;
  if (answer.error || !claims || typeof claims.sub !== "string" || !claims.sub) {
    return;
  }
  const exp = typeof claims.exp === "number" ? claims.exp * 1000 : now;
  const expiresAt = Math.min(now + VERIFIED_TOKEN_TTL_MS, exp);
  if (expiresAt <= now) return;
  if (verified.size >= MAX_VERIFIED_TOKENS) {
    for (const [key, entry] of verified) {
      if (entry.expiresAt <= now) verified.delete(key);
    }
    // Still full: drop the oldest entry (Map keeps insertion order).
    if (verified.size >= MAX_VERIFIED_TOKENS) {
      const oldest = verified.keys().next().value;
      if (oldest !== undefined) verified.delete(oldest);
    }
  }
  verified.set(token, { expiresAt, answer });
}

/**
 * Makes `auth.getClaims()` (no arguments: the cookie session) reuse an
 * earlier verification of the same access token. Calls with an explicit JWT or
 * options go straight through. Returns the same auth object.
 */
export function withCachedGetClaims<T extends ClaimsAuth>(
  auth: T,
  now: () => number = Date.now,
): T {
  if (
    typeof auth?.getClaims !== "function" ||
    typeof auth.getSession !== "function"
  ) {
    return auth;
  }
  const original = auth.getClaims.bind(auth) as unknown as ClaimsCall;
  const cached = async (jwt?: string, options?: unknown): Promise<ClaimsAnswer> => {
    if (jwt !== undefined || options !== undefined) return original(jwt, options);

    // Reads the cookie session (and refreshes it when it has run out), as
    // getClaims() itself does first.
    let token: string | null | undefined;
    try {
      const session = (await auth.getSession()) as SessionAnswer;
      token = session.error ? null : session.data?.session?.access_token;
    } catch {
      token = null;
    }
    if (!token) return original();

    const hit = verified.get(token);
    if (hit) {
      if (hit.expiresAt > now()) return hit.answer;
      verified.delete(token);
    }

    const inflight = inflightChecks();
    const pending = inflight.get(token);
    if (pending) return pending;

    const check = original(token)
      .then((answer) => {
        remember(token, answer, now());
        return answer;
      })
      .finally(() => {
        inflight.delete(token);
      });
    inflight.set(token, check);
    return check;
  };
  (auth as unknown as { getClaims: ClaimsCall }).getClaims = cached;
  return auth;
}
