// @vitest-environment jsdom

import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import {
  abandonedTakes,
  appendTakeChunk,
  dropChunkTake,
  listChunkTakes,
  readTakeAudio,
  saveChunkTake,
  type ChunkTake,
} from "./recording-chunk-store";

function take(overrides: Partial<ChunkTake> = {}): ChunkTake {
  return {
    recordingId: "rec-1",
    walkthroughId: "walk-1",
    startedAt: "2026-11-23T15:00:00.000Z",
    mimeType: "audio/webm",
    pauseSpans: [],
    levelProfile: null,
    updatedAt: 1,
    ...overrides,
  };
}

async function text(blob: Blob | null) {
  return blob ? new TextDecoder().decode(await blob.arrayBuffer()) : null;
}

describe("audio kept on the device while recording", () => {
  it("puts a take back together in order, whatever order the chunks landed", async () => {
    const env = { indexedDb: new IDBFactory() };
    expect(await saveChunkTake(take(), env)).toBe(true);
    await appendTakeChunk({ recordingId: "rec-1", seq: 1, blob: new Blob(["B"], { type: "audio/webm;codecs=opus" }) }, env);
    await appendTakeChunk({ recordingId: "rec-1", seq: 0, blob: new Blob(["A"], { type: "audio/webm;codecs=opus" }) }, env);
    await appendTakeChunk({ recordingId: "rec-1", seq: 2, blob: new Blob(["C"]) }, env);
    const audio = await readTakeAudio("rec-1", env);
    expect(await text(audio)).toBe("ABC");
    expect(audio?.type).toBe("audio/webm");
    const [stored] = await listChunkTakes("walk-1", env);
    expect(stored.updatedAt).toBeGreaterThan(1);
  });

  it("forgets a take and its audio", async () => {
    const env = { indexedDb: new IDBFactory() };
    await saveChunkTake(take(), env);
    await appendTakeChunk({ recordingId: "rec-1", seq: 0, blob: new Blob(["A"]) }, env);
    await dropChunkTake("rec-1", env);
    expect(await listChunkTakes("walk-1", env)).toEqual([]);
    expect(await readTakeAudio("rec-1", env)).toBeNull();
  });

  it("lists only takes for the walkthrough asked about", async () => {
    const env = { indexedDb: new IDBFactory() };
    await saveChunkTake(take(), env);
    await saveChunkTake(take({ recordingId: "rec-2", walkthroughId: "walk-2" }), env);
    expect((await listChunkTakes("walk-2", env)).map((t) => t.recordingId)).toEqual(["rec-2"]);
  });

  it("works out which takes a dead tab left behind", () => {
    const now = 100_000;
    const takes = [
      take({ recordingId: "live-here", updatedAt: 0 }),
      take({ recordingId: "other-tab", updatedAt: now - 5_000 }),
      take({ recordingId: "dead", updatedAt: now - 60_000 }),
    ];
    expect(
      abandonedTakes(takes, { liveRecordingId: "live-here", now }).map((t) => t.recordingId),
    ).toEqual(["dead"]);
  });

  it("does nothing on a device with no storage", async () => {
    const env = { indexedDb: null };
    expect(await saveChunkTake(take(), env)).toBe(false);
    expect(await appendTakeChunk({ recordingId: "rec-1", seq: 0, blob: new Blob(["A"]) }, env)).toBe(false);
    expect(await listChunkTakes("walk-1", env)).toEqual([]);
  });
});
