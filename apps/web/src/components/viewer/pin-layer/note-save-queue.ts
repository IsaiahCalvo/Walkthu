const noteSaveQueues = new Map<string, Promise<void>>();

/** Serializes writes for one persisted note across editor mounts and surfaces. */
export function enqueueNoteSave(key: string, save: () => Promise<void>): Promise<void> {
  const previous = noteSaveQueues.get(key) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(save)
    .catch(() => undefined);

  noteSaveQueues.set(key, next);
  void next.then(() => {
    if (noteSaveQueues.get(key) === next) noteSaveQueues.delete(key);
  });

  return next;
}
