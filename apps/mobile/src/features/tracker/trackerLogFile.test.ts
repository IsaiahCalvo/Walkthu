import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock("expo-file-system", () => {
  class File {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
    get exists() {
      return disk.has(this.uri);
    }
    create() {
      disk.set(this.uri, new Uint8Array(0));
    }
    async write(bytes: Uint8Array, opts?: { append?: boolean }) {
      const old = opts?.append ? (disk.get(this.uri) ?? new Uint8Array(0)) : new Uint8Array(0);
      const next = new Uint8Array(old.length + bytes.length);
      next.set(old);
      next.set(bytes, old.length);
      disk.set(this.uri, next);
    }
    async bytes() {
      return disk.get(this.uri) ?? new Uint8Array(0);
    }
  }
  class Directory {
    constructor(public uri: string) {}
    list() {
      return [...disk.keys()].filter((k) => k.startsWith(this.uri)).map((k) => new File(k));
    }
  }
  return { File, Directory };
});
vi.mock("expo-file-system/legacy", () => ({ makeDirectoryAsync: vi.fn(async () => {}) }));
vi.mock("@/storage/walkthroughFiles", () => ({
  ensureWalkthroughFolders: vi.fn(async (id: string) => ({ absolute: { root: `file:///docs/walkthroughs/${id}` } })),
}));

import { SimulatedTrackerTransport, TrackerSession, decodeRawLog } from "@walkthrough/shared";
import { TrackerLogWriter, listTrackerLogs, openTrackerLog, readTrackerLog } from "./trackerLogFile";
import { trackerSavedText } from "./trackerLogPayload";

beforeEach(() => {
  disk.clear();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

describe("tracker log saved during the walk (C4)", () => {
  it("adds to the file every few seconds, so a crash keeps all but the last seconds", async () => {
    const { path, writer } = await openTrackerLog("w1", "sim-a1", new Date("2026-11-16T12:00:00Z"));
    expect(path).toBe("file:///docs/walkthroughs/w1/tracker/2026-11-16T12-00-00-000Z.wtlog");
    const transport = new SimulatedTrackerTransport({ tickMs: 100 });
    const session = new TrackerSession(transport, "sim-a1", undefined, { onRaw: writer.push, keepAudio: false });
    await session.connect();
    await session.start();

    await vi.advanceTimersByTimeAsync(4900);
    expect(disk.get(path)).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    const first = disk.get(path)!.length;
    expect(first).toBeGreaterThan(10_000);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(disk.get(path)!.length).toBeGreaterThan(first * 3);

    // the app dies here: no stop, no final save. Rebuild from what is on disk.
    const samplesAtCrash = session.counts.imu;
    const back = await readTrackerLog(path);
    expect(back.meta).toMatchObject({ version: 1, deviceId: "sim-a1", walkthroughId: "w1" });
    expect(back.log.imu.length).toBeGreaterThan(samplesAtCrash - 5.2 * 200);
    expect(back.log.events.map((e) => e.code)).toEqual(["start"]);
    expect(back.timeSync.length).toBeGreaterThanOrEqual(5);
    expect(back.log.replies.length).toBe(back.timeSync.length);
    expect(await listTrackerLogs("w1")).toEqual([path]);
    // a half-written last block still reads
    const cut = decodeRawLog(disk.get(path)!.subarray(0, disk.get(path)!.length - 7));
    expect(cut.truncated).toBe(true);
    expect(cut.log.imu.length).toBeGreaterThan(back.log.imu.length - 41);

    await session.stop();
    await writer.close();
    const whole = await readTrackerLog(path);
    expect(whole.log.imu.length).toBe(session.counts.imu);
    expect(whole.log.imu).toEqual(session.log.imu);
    expect((await readTrackerLog(path, { keepSamples: false })).log.counts!.imu).toBe(session.counts.imu);
    expect(writer.allSaved).toBe(true);
    await session.close();
  });

  it("tells the tracker what is on disk, so a drop sends again only what was not saved", async () => {
    const transport = new SimulatedTrackerTransport({ tickMs: 100 });
    const holder: { session?: TrackerSession } = {};
    const { path, writer } = await openTrackerLog("w2", "sim-a1", new Date("2026-11-16T12:00:00Z"), {
      mark: () => holder.session!.lastDataSeq,
      onSaved: (seq) => void holder.session!.ack(seq),
    });
    const session = (holder.session = new TrackerSession(transport, "sim-a1", undefined, { onRaw: writer.push, ackSaved: true }));
    await session.connect();
    await session.start();
    await vi.advanceTimersByTimeAsync(4900);
    expect(transport.storedCount("sim-a1")).toBeGreaterThan(40);
    await vi.advanceTimersByTimeAsync(200);
    // saved and acknowledged: the tracker let go of all but the last moments
    expect(transport.storedCount("sim-a1")).toBeLessThan(5);
    await vi.advanceTimersByTimeAsync(2000);
    transport.drop("sim-a1");
    await vi.advanceTimersByTimeAsync(4000);
    await session.stop();
    await writer.close();
    const back = await readTrackerLog(path);
    expect(back.log.imu.length).toBe(session.counts.imu);
    expect(new Set(back.log.imu.map((x) => x.t)).size).toBe(back.log.imu.length);
    expect(back.log.imu.length).toBeGreaterThanOrEqual(11 * 200 - 40);
    expect(session.log.duplicatePackets).toBeGreaterThan(10);
    await session.close();
  });

  it("does not acknowledge a save that failed", async () => {
    const saved: number[] = [];
    let fail = true;
    const writer = new TrackerLogWriter(
      { append: async () => (fail ? Promise.reject(new Error("disk busy")) : undefined) },
      {},
      { flushEveryMs: 1000, mark: () => 42, onSaved: (m) => saved.push(m) },
    );
    await vi.advanceTimersByTimeAsync(2500);
    expect(saved).toEqual([]);
    fail = false;
    await vi.advanceTimersByTimeAsync(1000);
    expect(saved).toEqual([42]);
    await writer.close();
  });

  it("keeps data in order through a failed write and tries again", async () => {
    const chunks: Uint8Array[] = [];
    let fail = 2;
    const writer = new TrackerLogWriter(
      {
        append: async (b) => {
          if (fail-- > 0) throw new Error("disk busy");
          chunks.push(b);
        },
      },
      { deviceId: "x" },
      { flushEveryMs: 1000 },
    );
    for (let i = 0; i < 5; i++) {
      writer.push(Uint8Array.of(0, 1, 0, i));
      await vi.advanceTimersByTimeAsync(1000);
    }
    await writer.close();
    expect(writer.allSaved).toBe(true);
    const all = chunks.flatMap((c) => Array.from(c));
    const d = decodeRawLog(Uint8Array.from(all));
    expect(d.meta).toEqual({ deviceId: "x" });
    expect(all.slice(-20)).toEqual([0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 3, 0, 1, 0, 4]);
    expect(writer.savedBytes).toBe(all.length);
  });

  it("saves early when a lot is waiting, and gives up holding data when the disk never works", async () => {
    let writes = 0;
    const ok = new TrackerLogWriter({ append: async () => void writes++ }, {}, { flushAtBytes: 1000 });
    for (let i = 0; i < 50; i++) ok.push(new Uint8Array(100));
    await vi.advanceTimersByTimeAsync(0);
    expect(writes).toBeGreaterThan(0);
    await ok.close();

    const bad = new TrackerLogWriter({ append: async () => Promise.reject(new Error("full")) }, {}, { maxWaitingBytes: 5000 });
    for (let i = 0; i < 100; i++) bad.push(new Uint8Array(100));
    await bad.close();
    expect(bad.lostBytes).toBeGreaterThan(4000);
    expect(bad.allSaved).toBe(false);
    expect(trackerSavedText(10, bad.allSaved)).toBe("Couldn't save all the tracker data on this device.");
    expect(trackerSavedText(10, true)).toBe("Saved 10 motion samples with this walk");
  });
});
