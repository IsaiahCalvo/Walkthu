import { whileSaving } from "@/lib/saves-in-flight";
import { UNREACHABLE, type Unreachable } from "@/lib/server-reach";

/**
 * Sends to the server one at a time, per walkthrough.
 *
 * New Nodes: the server finds an earlier send by its client id, and names a
 * Node from the ones already saved. Two sends at once each looked before the
 * other had saved: one Node became two (#1159), and Nodes placed quickly
 * shared a name (#724).
 *
 * A browser lock keeps other tabs of this device in the same line, so two
 * tabs coming back online don't both send what they share (#816).
 */

/** A send with no answer by now gives up its turn, so it can't hold the rest. */
export const SEND_TURN_MS = 30_000;

const lastTurn = new Map<string, Promise<unknown>>();

export function createNodeInTurn<T>(walkthroughId: string, send: () => Promise<T>) {
  return whileSaving(walkthroughId, () =>
    inLine(`walkthru-node-create:${walkthroughId}`, () => answerInTime(send())),
  );
}

/** Runs `turn` once every earlier one in the same line, in any tab, is done. */
export async function inLine<T>(line: string, turn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (typeof locks?.request === "function") return await locks.request(line, turn);
  const next = (lastTurn.get(line) ?? Promise.resolve()).then(turn, turn);
  lastTurn.set(line, next);
  const forget = () => {
    if (lastTurn.get(line) === next) lastTurn.delete(line);
  };
  void next.then(forget, forget);
  return next;
}

/** A request that never answers counts as not reaching the server. */
export function answerInTime<T>(answer: Promise<T>): Promise<T | Unreachable> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Unreachable>((resolve) => {
    timer = setTimeout(() => resolve(UNREACHABLE), SEND_TURN_MS);
  });
  return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}
