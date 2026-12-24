import { DESKTOP_SAVED_EVENT, type DesktopActionCall } from "./desktop-app";
import { actionKey, keepJson, openKept, readKeptJson } from "./kept-store";
import type { WalkPart } from "./kept-walks";
import { isNewWalk } from "./new-walk-list";
import { serverAnswers, wasSilent } from "./server-answers";

// Server actions in the desktop app. Two things happen around them: the few
// that only read something a walk needs answer from this computer when the
// server can't be reached, and every save says so, for kept-walks.ts.

/** Reads whose answer is kept. The link inside stands for a kept file (worker-data.js). */
const KEPT_READS = new Set(["getSignedReadUrlForRecordingAction"]);
const KEPT_READ_MS = 5_000;
const SLOW_ACTION_MS = 4_000;
/** The person is waiting to talk: on a Wi-Fi that never answers it records on this computer. */
const STARTS_RECORDING = /^start(Device|Walkthrough)Recording/;

// By name, so a new action needs nothing here. One that only asks something,
// some of them every few seconds, must not have the whole walk read again.
const SAVES =
  /^(attach|commit|copy|create|delete|end|finalize|finish|generateMeeting|mutate|register|rename|restore|save|syncNode|transcribe|update|upsert)/;
const NOT_THE_WALK = /UploadUrl|ShareLink|EditLink|DeviceTrace|Template|Organization|Account|Password|DisplayName|Stamps/;
const PAGES = /Page|Floor|Drawing|Imported/;

export type SavedDetail = {
  /** Null when the action only named a Node or a file: it is the open walk. */
  walkthroughId: string | null;
  parts: WalkPart[];
};

/** What of a walk an action changed; nothing for one that changed none of it. */
export function savedParts(name: string): WalkPart[] {
  if (!SAVES.test(name) || NOT_THE_WALK.test(name)) return [];
  if (PAGES.test(name)) return ["details", "marks"];
  return /Annotation/.test(name) ? ["marks"] : ["details"];
}

function walkOf(args: unknown[]): string | null {
  const input = args[0];
  const id =
    typeof FormData !== "undefined" && input instanceof FormData
      ? input.get("walkthroughId")
      : input && typeof input === "object"
        ? (input as { walkthroughId?: unknown }).walkthroughId
        : null;
  return typeof id === "string" ? id : null;
}

/** What makes a waiting walk on the server. */
const MAKES_THE_WALK = new Set(["registerFloorAssetAction", "cancelFloorAssetUploadAction"]);

/**
 * Is this about a walk the server doesn't have yet? It would say there is no
 * such walk, and the change would be dropped as refused. With no answer
 * instead, it waits here as it does with no internet.
 */
function isTooEarly(name: string, args: unknown[]): boolean {
  if (MAKES_THE_WALK.has(name)) return false;
  const named = args.flatMap((arg) => (typeof arg === "string" ? [arg] : Array.isArray(arg) ? arg : []));
  return [walkOf(args), ...named].some((id) => typeof id === "string" && isNewWalk(id));
}

const refused = (result: unknown) =>
  Boolean(result && typeof result === "object" && (result as { ok?: unknown }).ok === false);

export async function desktopAction<T>(name: string, args: unknown[], call: DesktopActionCall<T>): Promise<T> {
  if (isTooEarly(name, args)) return call(AbortSignal.abort());
  if (!KEPT_READS.has(name)) {
    const result = await whileServerAnswers(call, STARTS_RECORDING.test(name));
    const parts = refused(result) ? [] : savedParts(name);
    if (parts.length > 0) {
      window.dispatchEvent(
        new CustomEvent<SavedDetail>(DESKTOP_SAVED_EVENT, { detail: { walkthroughId: walkOf(args), parts } }),
      );
    }
    return result;
  }
  const key = actionKey(name, args);
  const cache = await openKept().catch(() => null);
  const kept = cache ? await readKeptJson<T>(cache, key) : null;
  const running = call();
  try {
    const result = kept === null ? await running : await within(running, KEPT_READ_MS);
    if (cache && !refused(result)) await keepJson(cache, key, result).catch(() => {});
    return result;
  } catch (error) {
    running.catch(() => {});
    if (kept === null || (error as { isTransportError?: boolean }).isTransportError !== true) throw error;
    return kept;
  }
}

const underWay = new Set<AbortController>();

/**
 * On a Wi-Fi with no internet a request waits for minutes and gets no error,
 * so a save would not be kept here all that time. A request that is only slow
 * goes on; when the server itself doesn't answer it is called off, and until
 * the server answers again the next ones fail at once.
 */
function whileServerAnswers<T>(call: DesktopActionCall<T>, atOnce: boolean): Promise<T> {
  if (wasSilent()) {
    void serverAnswers();
    return call(AbortSignal.abort());
  }
  const stop = new AbortController();
  underWay.add(stop);
  const watch = async (wait: number) => {
    await new Promise((resolve) => window.setTimeout(resolve, wait));
    while (underWay.has(stop)) {
      if (!(await serverAnswers())) return stop.abort();
      await new Promise((resolve) => window.setTimeout(resolve, SLOW_ACTION_MS));
    }
  };
  void watch(atOnce ? 0 : SLOW_ACTION_MS);
  return call(stop.signal).finally(() => underWay.delete(stop));
}

/** The window closes: a save that got no answer yet is kept here, by its own "no connection" way. */
export function callOffActions() {
  for (const stop of underWay) stop.abort();
}

function within<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(Object.assign(new Error("No answer."), { isTransportError: true })), ms);
    promise.then(resolve, reject).finally(() => window.clearTimeout(timer));
  });
}
