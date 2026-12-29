// Walkthru's types for Survey's serverReachable.js (copied byte for byte; see README.md).
export function canReachServer(baseUrl: string | null | undefined, options?: { timeoutMs?: number; fetchImpl?: typeof fetch; online?: boolean }): Promise<boolean>;
export const SERVER_UNREACHABLE: "SERVER_UNREACHABLE";
export function readUnlessServerGone<T>(read: () => T | Promise<T>, options: { check: (timeoutMs: number) => boolean | Promise<boolean>; checksMs?: number[] }): Promise<T>;
export type ServerWatch = {
  isGone(): boolean;
  subscribe(listener: () => void): () => void;
  ask(): Promise<void>;
  wrap(fetchImpl: typeof fetch): typeof fetch;
};
export function createServerWatch(options: { check: () => boolean | Promise<boolean>; slowMs?: number; retryMs?: number[] }): ServerWatch;
/** Survey's own watch: it reads Survey's address, which Walkthru doesn't set. Make one with createServerWatch. */
export const serverWatch: ServerWatch;
/** Runs `fn` when the server answers again. Give it Walkthru's own watch. */
export function onServerBack(fn: () => void, watch?: Pick<ServerWatch, "isGone" | "subscribe">): () => void;
