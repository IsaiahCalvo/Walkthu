import { UNREACHABLE, type Unreachable } from "@/lib/server-reach";

/**
 * Sends new Nodes one at a time per walkthrough.
 *
 * The server finds an earlier send by its client id, and names a Node from
 * the ones already saved. Two sends at once each looked before the other had
 * saved: one Node became two (#1159), and Nodes placed quickly shared a name
 * (#724). A browser lock keeps other tabs of this device in the same line.
 */

/** A send with no answer by now gives up its turn, so it can't hold the rest. */
export const NODE_CREATE_TURN_MS = 30_000;

const lastTurn = new Map<string, Promise<unknown>>();

export async function createNodeInTurn<T>(
  walkthroughId: string,
  send: () => Promise<T>,
): Promise<T | Unreachable> {
  const turn = () => answerInTime(send);
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (typeof locks?.request === "function") {
    return await locks.request(`walkthru-node-create:${walkthroughId}`, turn);
  }
  const next = (lastTurn.get(walkthroughId) ?? Promise.resolve()).then(turn, turn);
  lastTurn.set(walkthroughId, next);
  const forget = () => {
    if (lastTurn.get(walkthroughId) === next) lastTurn.delete(walkthroughId);
  };
  void next.then(forget, forget);
  return next;
}

function answerInTime<T>(send: () => Promise<T>): Promise<T | Unreachable> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Unreachable>((resolve) => {
    timer = setTimeout(() => resolve(UNREACHABLE), NODE_CREATE_TURN_MS);
  });
  return Promise.race([send(), late]).finally(() => clearTimeout(timer));
}
