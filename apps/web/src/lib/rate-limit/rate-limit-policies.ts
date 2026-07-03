// Per-surface rate-limit policies. Each `kind` maps to a window + cap and a
// scope hint used only to namespace keys (so a per-IP hit and a per-user hit on
// the same surface never collide). Numbers follow the security audit's
// "Rate-limit recommendations" section (docs/security-audit-2026-07-01.md).

export type RateLimitScope = "ip" | "user" | "token" | "global";

export type RateLimitPolicy = {
  limit: number;
  windowMs: number;
};

export type RateLimitKind =
  // Auth entry points — signup / password-reset / magic-link: 5 / hour / IP.
  | "auth-entry"
  // Public share-page HTML render (one service-role RPC per hit). A coarse
  // render guard, kept SEPARATE from asset egress so one page open (render +
  // its asset fan-out) can't self-exhaust a single shared bucket: 30 / min /
  // IP or token.
  | "share-page"
  // Public share-token asset egress (`/api/shared/[token]/asset`). One page
  // open fans out to one request PER asset (every photo/floor-plan/PDF), so the
  // cap must absorb a realistic cold load from several concurrent viewers of
  // the same link — not a per-request budget. Bounded high to stop a runaway
  // loop while never 429-ing an ordinary multi-asset view: 600 / min / IP or
  // token.
  | "share-asset"
  // Stripe checkout-session creation: 5 / min / user (also per-IP guarded).
  | "billing-checkout"
  // Authenticated PDF/asset proxy: 60 / min / user (also per-IP guarded).
  | "asset-proxy"
  // Coarse per-IP global cap enforced in the request proxy.
  | "global-ip";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const RATE_LIMIT_POLICIES: Record<RateLimitKind, RateLimitPolicy> = {
  "auth-entry": { limit: 5, windowMs: HOUR },
  // Coarse per-render guard; a human opening/refreshing a link a handful of
  // times a minute stays well under, a scripted render loop trips.
  "share-page": { limit: 30, windowMs: MINUTE },
  // Fan-out-aware: a single cold page load legitimately pulls dozens–hundreds
  // of assets, and several people opening the same link share the per-token
  // bucket. 600/min (10 req/s) still hard-caps a forwarded-link download loop
  // — and repeat opens hit the CDN (public, max-age=300), not Storage.
  "share-asset": { limit: 600, windowMs: MINUTE },
  "billing-checkout": { limit: 5, windowMs: MINUTE },
  "asset-proxy": { limit: 60, windowMs: MINUTE },
  // Coarse outer layer: 100 requests / 10s / IP across the whole app.
  "global-ip": { limit: 100, windowMs: 10_000 },
};
