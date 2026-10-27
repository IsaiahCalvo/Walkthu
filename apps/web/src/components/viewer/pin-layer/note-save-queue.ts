const noteSaveQueues = new Map<string, Promise<void>>();

export function hasPendingNoteSave(key: string): boolean {
  return noteSaveQueues.has(key);
}

/** Serializes writes for one persisted note across editor mounts and surfaces. */
export function enqueueNoteSave<T>(key: string, save: () => Promise<T>): Promise<T> {
  const previous = noteSaveQueues.get(key) ?? Promise.resolve();
  const next = previous.then(save);
  // Observe failures for queue housekeeping, while returning the original result
  // so the editor can report a failed authenticated save and offer a retry.
  const continuation = next.then(() => undefined, () => undefined);

  noteSaveQueues.set(key, continuation);
  void continuation.then(() => {
    if (noteSaveQueues.get(key) === continuation) noteSaveQueues.delete(key);
  });

  return next;
}
