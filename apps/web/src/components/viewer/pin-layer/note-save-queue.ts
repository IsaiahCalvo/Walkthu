const noteSaveQueues = new Map<string, Promise<void>>();
const deferredSaves = new Map<
  string,
  { timer: ReturnType<typeof setTimeout>; save: () => Promise<void> }
>();
const failedSaves = new Map<string, () => Promise<void>>();

/** Serializes writes for one persisted note across editor mounts and surfaces. */
export function enqueueNoteSave(
  key: string,
  save: () => Promise<void>,
): Promise<void> {
  failedSaves.delete(key);
  const previous = noteSaveQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      failedSaves.delete(key);
      await save();
      failedSaves.delete(key);
    })
    .catch(() => {
      failedSaves.set(key, save);
    });

  noteSaveQueues.set(key, next);
  void next.then(() => {
    if (noteSaveQueues.get(key) === next) noteSaveQueues.delete(key);
  });

  return next;
}

export function deferNoteSave(
  key: string,
  save: () => Promise<void>,
  delay: number,
) {
  const previous = deferredSaves.get(key);
  if (previous) clearTimeout(previous.timer);
  const timer = setTimeout(() => {
    if (deferredSaves.get(key)?.timer === timer)
      void flushDeferredNoteSave(key);
  }, delay);
  deferredSaves.set(key, { timer, save });
  return timer;
}
export function flushDeferredNoteSave(key: string): Promise<void> {
  const deferred = deferredSaves.get(key);
  if (deferred) {
    clearTimeout(deferred.timer);
    deferredSaves.delete(key);
    return enqueueNoteSave(key, deferred.save);
  }
  return noteSaveQueues.get(key) ?? Promise.resolve();
}
export async function flushPageNoteSaves(
  walkthroughId: string,
  nodeIds: readonly string[],
): Promise<boolean> {
  const keys = new Set(
    nodeIds.map(
      (nodeId) => `walkthrough:${walkthroughId}:node:${nodeId}:notes`,
    ),
  );
  for (const key of keys) {
    const failed = failedSaves.get(key);
    if (failed && !deferredSaves.has(key)) deferNoteSave(key, failed, 0);
  }
  await Promise.all([...keys].map(flushDeferredNoteSave));
  return [...keys].every((key) => !failedSaves.has(key));
}
