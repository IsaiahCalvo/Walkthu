// Walkthru's types for Survey's lostRelease.js.
/** Once, at the start, before any other listener: a drag whose release the browser never heard ends where it was. Returns the way out. */
export function endLostDrags(win?: Window): () => void;
