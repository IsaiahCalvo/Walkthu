// Walkthru's types for Survey's signedInRequestGuard.js (copied byte for byte; see README.md).
export type SavedSession = { access_token: string; refresh_token: string; expires_at?: number };
export function readStoredSession(readItem: () => string | null): SavedSession | null;
export function withSignedInGuard(fetchImpl: typeof fetch, options: { publicKey: string; readItem: () => string | null; now?: () => number }): typeof fetch;
