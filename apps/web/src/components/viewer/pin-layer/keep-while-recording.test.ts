// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { countPendingMedia, uploadsInFlight, withStore } from "@/lib/pending-media";
import type { AudioRecorderHandle } from "./audio-recorder";
import { keepWhileRecording } from "./keep-while-recording";

// KAL-1054: a reload while a person spoke into a Node lost all that was said.
type Row = { localId: string; nodeId: string; bytes: ArrayBuffer; durationMs: number; mimeType: string };
const kept = () => withStore<Row[]>(undefined, "readonly", (store) => store.getAll());
const said = (words: string) => ({ blob: new Blob([words]), mimeType: "audio/webm;codecs=opus", fileExtension: "webm" });

let elapsed = 0;
let words = "";
const recorder = {
  getElapsedMs: () => elapsed,
  soFar: () => (words ? said(words) : null),
  stop: vi.fn(async () => ({ ...said("all of it"), durationMs: elapsed })),
  cancel: vi.fn(),
} as unknown as AudioRecorderHandle;
const speak = async (ms: number, soFar: string) => {
  elapsed = ms;
  words = soFar;
  await vi.advanceTimersByTimeAsync(1000);
};

beforeEach(() => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] }));
afterEach(() => {
  vi.useRealTimers();
  elapsed = 0;
  words = "";
});

it("keeps what is said as it grows, under one id, for the Node it is on now", async () => {
  let nodeId = "optimistic-1";
  const held = keepWhileRecording(recorder, () => ({ walkthroughId: "w", nodeId }));
  await speak(1000, "one");
  expect(await kept()).toEqual([]);
  await speak(2100, "one two");
  await vi.waitFor(async () => expect(await kept()).toHaveLength(1));
  // Not a file that waits to go up while this page still records it.
  expect(await countPendingMedia("w")).toBe(0);
  nodeId = "node-1";
  await speak(4200, "one two three four");
  await vi.waitFor(async () => expect((await kept())[0]).toMatchObject({ nodeId: "node-1", durationMs: 4200, mimeType: "audio/webm" }));
  expect(await kept()).toHaveLength(1);

  const { localId } = await held.stop();
  expect(localId).toBe((await kept())[0]!.localId);
  uploadsInFlight.forget(localId!);
  await vi.waitFor(async () => expect(await kept()).toEqual([]));
});

it("asks before the page closes, and forgets a recording thrown away", async () => {
  const held = keepWhileRecording(recorder, () => ({ walkthroughId: "w", nodeId: "node-1" }));
  await speak(3000, "one");
  await vi.waitFor(async () => expect(await kept()).toHaveLength(1));
  expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
  held.cancel();
  expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
  await vi.waitFor(async () => expect(await kept()).toEqual([]));
});
