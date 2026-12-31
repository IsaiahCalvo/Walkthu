// Walkthru's types for Survey's signInClock.js (copied byte for byte; see README.md).
export function withDeviceClock(fetchImpl: typeof fetch, options?: { now?: () => number }): typeof fetch;
export function withRenewedSignIn(fetchImpl: typeof fetch, options: { publicKey: string; renew: (used: string) => Promise<string | null>; clock?: () => number }): typeof fetch;
