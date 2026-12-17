/**
 * One flag shared by the outbox replay (syncOutbox, which the sync
 * coordinator runs) and the few local writes that take a queued operation
 * back off the outbox (the engine plan's Node Undo).
 *
 * A queued operation may be on its way to the server while a replay runs:
 * the replay reads its batch first and marks each row synced only after the
 * server answered. Taking a row back in that window could undo a change on
 * the phone that the server keeps. So:
 * - a replay counts as in flight from the moment it is asked for until it ends;
 * - a take-back is refused while one is in flight;
 * - a replay asked for during a take-back waits for it before it reads its batch.
 *
 * It has no imports, so both localDatabase and syncQueue can use it.
 */

const replaysInFlight = new Map<string, number>();
const takeBacks = new Map<string, Promise<unknown>>();

export class OutboxReplayInFlightError extends Error {
  constructor() {
    super("The outbox is being sent right now.");
    this.name = "OutboxReplayInFlightError";
  }
}

export function isOutboxReplayInFlight(ownerId: string) {
  return (replaysInFlight.get(ownerId) ?? 0) > 0;
}

/** Runs one outbox replay for an owner, counted as in flight from this call. */
export async function runOutboxReplay<T>(ownerId: string, replay: () => Promise<T>): Promise<T> {
  replaysInFlight.set(ownerId, (replaysInFlight.get(ownerId) ?? 0) + 1);
  try {
    // A take-back that started first finishes before this replay reads its batch.
    for (let held = takeBacks.get(ownerId); held; held = takeBacks.get(ownerId)) {
      await held.catch(() => undefined);
      if (takeBacks.get(ownerId) === held) takeBacks.delete(ownerId);
    }
    return await replay();
  } finally {
    const left = (replaysInFlight.get(ownerId) ?? 1) - 1;
    if (left > 0) replaysInFlight.set(ownerId, left);
    else replaysInFlight.delete(ownerId);
  }
}

/**
 * Runs a write that takes a queued operation back off the outbox. Throws
 * OutboxReplayInFlightError, without running it, while a replay is in flight.
 */
export function withOutboxTakeBack<T>(ownerId: string, task: () => Promise<T>): Promise<T> {
  if (isOutboxReplayInFlight(ownerId)) return Promise.reject(new OutboxReplayInFlightError());
  const previous = takeBacks.get(ownerId) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  takeBacks.set(ownerId, run);
  const clear = () => {
    if (takeBacks.get(ownerId) === run) takeBacks.delete(ownerId);
  };
  run.then(clear, clear);
  return run;
}
