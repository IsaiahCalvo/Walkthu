// Walkthru's types for Survey's quickOfflineAuth.js (copied byte for byte; see README.md).
import type { ServerWatch } from "./serverReachable.js";
import type { SavedSession } from "./signedInRequestGuard.js";
/** Changes the client in place: while the server is gone, a sign-in that ran out answers at once. */
export function withQuickOfflineAuth<T>(client: T, options: { watch: Pick<ServerWatch, "isGone" | "subscribe">; readSaved: () => SavedSession | null; now?: () => number; online?: () => boolean | undefined }): T;
