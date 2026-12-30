// Walkthru shim for Survey's src/utils/serverReachable.js (KAL-1076): a box
// that could not load asks again when Walkthru's own watch says the server is
// back. Walkthru's own file, never synced.
import { serverWatch } from '@/lib/server-watch';

export const onServerBack = (fn) => serverWatch.subscribe(() => { if (!serverWatch.isGone()) fn(); });
