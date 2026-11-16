import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  Cmd,
  FragmentJoiner,
  MsgType,
  RawKind,
  RawLog,
  addMessage,
  addNotification,
  decodeAdpcm,
  decodeMessage,
  decodeRawLog,
  emptyLog,
  encodeCommand,
  encodeMetaRecord,
  encodeRawRecord,
  encodeTimeSyncRecord,
  finishLog,
  splitLogByBoot,
} from "./protocol";
import { fitClock, fitClocksByBoot, toAppMs } from "./clock";
import { encodeEvent, encodeReply, encodeSensor, encodeStatus, fragment } from "./simulated";

const still = (n: number) => Array.from({ length: n }, () => ({ acc: [0, 0, 9.8], gyr: [0, 0, 0] }));
const status = (t: number) => encodeStatus(t, { mv: 3990, pct: 80, charging: false, state: 1, audio: false, backlog: 0 });

describe("decoding messy data (M10)", () => {
  it("never throws on cut, empty or random messages", () => {
    const good = [encodeSensor(1e6, still(20), 1013), encodeEvent(5, 1), status(9), encodeReply(7, 3)];
    for (const msg of good) {
      for (let n = 0; n <= msg.length; n++) expect(() => decodeMessage(msg.subarray(0, n))).not.toThrow();
    }
    let seed = 7;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) & 255;
    for (let i = 0; i < 2000; i++) {
      const msg = Uint8Array.from({ length: rnd() % 80 }, rnd);
      expect(() => decodeMessage(msg)).not.toThrow();
    }
  });
  it("rejects a sensor message whose counts do not fit its length", () => {
    const msg = encodeSensor(1e6, still(20), 1013);
    expect(decodeMessage(msg.subarray(0, msg.length - 1)).type).toBe("unknown");
    const lying = msg.slice();
    lying[14] = 200;
    expect(decodeMessage(lying).type).toBe("unknown");
  });
  it("calls unknown types and unknown event codes unknown, not something else", () => {
    const odd = encodeEvent(5, 1);
    odd[0] = 99;
    expect(decodeMessage(odd).type).toBe("unknown");
    const d = decodeMessage(encodeEvent(5, 42));
    expect(d.type === "event" && d.event.code).toBe("unknown");
  });
  it("clamps bad audio lengths and indexes", () => {
    expect(decodeAdpcm(new Uint8Array(2), 9999, 0, 250).length).toBe(4);
    const audio = new Uint8Array(12 + 8 + 2);
    audio[0] = MsgType.Audio;
    new DataView(audio.buffer).setUint16(14, 60000, true);
    audio[18] = 255;
    const d = decodeMessage(audio);
    expect(d.type === "audio" && d.audio.pcm.length).toBe(4);
  });
  it("counts bad packets instead of throwing", () => {
    const j = new FragmentJoiner();
    expect(j.push(new Uint8Array(0))).toBeNull();
    expect(j.push(Uint8Array.of(1, 0, 0))).toBeNull();
    expect(j.push(Uint8Array.of(1, 0, 0, 0, 9))).toBeNull();
    expect(j.push(Uint8Array.of(1, 0, 5, 2, 9))).toBeNull();
    expect(j.bad).toBe(4);
    const log = emptyLog();
    expect(() => addNotification(log, j, "data", Uint8Array.of(2, 0, 0, 1, 1, 2, 3))).not.toThrow();
    expect(() => addNotification(log, j, "control", Uint8Array.of(1))).not.toThrow();
    expect(log.badMessages).toBe(2);
  });
  it("drops out-of-order fragments once per message and carries on", () => {
    const j = new FragmentJoiner();
    const a = fragment(encodeSensor(0, still(40), 1000), 1, 185);
    expect(a.length).toBe(3);
    j.push(a[0]);
    expect(j.push(a[2])).toBeNull();
    expect(j.push(a[1])).toBeNull();
    expect(j.dropped).toBe(1);
    // a message whose first fragment never came
    expect(j.push(fragment(encodeSensor(0, still(40), 1000), 2, 185)[1])).toBeNull();
    expect(j.dropped).toBe(2);
    const next = j.push(fragment(encodeEvent(5, 1), 3, 185)[0]);
    expect(decodeMessage(next!).type).toBe("event");
    expect(j.missed).toBe(0);
  });
  it("counts whole messages that never arrived, across the seq wrap", () => {
    const j = new FragmentJoiner();
    for (const seq of [65533, 65534, 2, 3, 7]) expect(j.push(fragment(encodeEvent(seq, 1), seq, 185)[0])).not.toBeNull();
    expect(j.missed).toBe(3 + 3);
    expect(j.dropped).toBe(0);
  });
});

describe("duplicate packets (H7)", () => {
  it("drops every packet delivered twice, single and multi fragment", () => {
    const log = emptyLog();
    const j = new FragmentJoiner();
    let seq = 0;
    for (let i = 0; i < 10; i++) {
      for (const p of fragment(encodeSensor(i * 1e5, still(20), 1000), seq++, 185)) {
        addNotification(log, j, "data", p);
        addNotification(log, j, "data", p.slice());
      }
      for (const p of fragment(encodeEvent(i * 1e5, 1), seq++, 185)) {
        addNotification(log, j, "data", p);
        addNotification(log, j, "data", p.slice());
      }
    }
    expect(log.imu.length).toBe(200);
    expect(log.events.length).toBe(10);
    expect(log.duplicatePackets).toBe(30);
    expect(log.droppedFragments).toBe(0);
    expect(log.missedMessages).toBe(0);
  });
  it("drops a whole message replayed a little later, but not a new message that reuses the seq", () => {
    const j = new FragmentJoiner();
    const a = fragment(encodeEvent(100, 1), 4, 185)[0];
    const b = fragment(encodeEvent(200, 1), 5, 185)[0];
    expect(j.push(a)).not.toBeNull();
    expect(j.push(b)).not.toBeNull();
    expect(j.push(a)).toBeNull();
    expect(j.duplicates).toBe(1);
    expect(j.push(fragment(encodeEvent(999, 1), 4, 185)[0])).not.toBeNull();
  });
  it("drops a message the tracker sends again after a lost link, however long ago, even though its backlog flag changed", () => {
    const log = emptyLog();
    const j = new FragmentJoiner();
    const msgs = Array.from({ length: 600 }, (_, i) => encodeSensor(i * 1e5, still(20), 1000));
    msgs.forEach((m, i) => fragment(m, i, 185).forEach((p) => addNotification(log, j, "data", p)));
    // link lost before any acknowledgement: the tracker rewinds and sends 100..599 again, then carries on
    j.reset();
    for (let i = 100; i < 600; i++) {
      const again = msgs[i].slice();
      again[2] |= 1;
      fragment(again, i, 185).forEach((p) => addNotification(log, j, "data", p));
    }
    fragment(encodeSensor(600 * 1e5, still(20), 1000), 600, 185).forEach((p) => addNotification(log, j, "data", p));
    expect(log.imu.length).toBe(601 * 20);
    expect(log.duplicatePackets).toBe(500);
    expect(log.missedMessages).toBe(0);
  });
});

describe("tracker restarts inside one log (H2)", () => {
  const BOOT = (3 << 24) | 0xabcdef;
  // "event-first": the boot event is the first thing heard after the restart.
  // "status-first": firmware 0.3 after a reconnect. The app reads status and syncs at once, then
  //   the tracker sends what it stored before the restart, then the boot event, then new data.
  // "no-event": firmware 0.2 never sends a boot event; only the clock shows the restart.
  function twoBoots(order: "event-first" | "status-first" | "no-event", bootIds = false) {
    const log = emptyLog();
    const j = new FragmentJoiner();
    let seq = 0;
    const data = (m: Uint8Array) => fragment(m, seq++, 185).forEach((p) => addNotification(log, j, "data", p));
    const st = (t: number, bootId: number) => encodeStatus(t, { mv: 3990, pct: 80, charging: false, state: 1, audio: false, backlog: 0, ...(bootIds ? { bootId, resetReason: 3 } : {}) });
    addNotification(log, j, "status", st(49e6, 0x111111));
    addNotification(log, j, "control", encodeReply(50e6, 1));
    for (let i = 0; i < 4; i++) data(encodeSensor(60e6 + i * 1e5, still(20), 1000));
    addNotification(log, j, "control", encodeReply(80e6, 2));
    const stored = () => {
      const m = encodeSensor(60e6 + 4e5, still(20), 1000);
      m[2] |= 1;
      data(m);
    };
    if (order === "event-first") {
      stored();
      data(encodeEvent(0, 6, BOOT));
    }
    addNotification(log, j, "status", st(2e6, 0xabcdef));
    addNotification(log, j, "control", encodeReply(3e6, 3));
    if (order !== "event-first") stored();
    if (order === "status-first") data(encodeEvent(0, 6, BOOT));
    for (let i = 0; i < 3; i++) data(encodeSensor(4e6 + i * 1e5, still(20), 1000));
    return log;
  }
  it.each([
    ["event-first", false],
    ["event-first", true],
    ["status-first", false],
    ["status-first", true],
  ] as const)("splits the log at the restart (%s, boot ids in status: %s)", (order, ids) => {
    const log = finishLog(twoBoots(order, ids));
    expect(log.boots).toHaveLength(1);
    expect(log.boots![0]).toMatchObject({ reason: 3, id: 0xabcdef });
    expect(log.boots![0].at.imu).toBe(100);
    // sorting must not pull the second boot's small times in front of the first boot's
    expect(log.imu[0].t).toBe(60e6);
    expect(log.imu[100].t).toBe(4e6);
    const parts = splitLogByBoot(log);
    expect(parts.map((p) => p.imu.length)).toEqual([100, 60]);
    expect(parts.map((p) => p.replies.map((r) => r.token))).toEqual([[1, 2], [3]]);
    expect(parts.map((p) => p.statuses.length)).toEqual([1, 1]);
    expect(log.missedMessages).toBe(0);
  });
  it("still sees the restart with old firmware that sends no boot event", () => {
    const log = twoBoots("no-event");
    expect(log.boots).toHaveLength(1);
    expect(log.boots![0]).toMatchObject({ reason: null, id: null });
    expect(splitLogByBoot(log).map((p) => p.replies.map((r) => r.token))).toEqual([[1, 2], [3]]);
  });
  it("does not call the tracker's first start-up a restart", () => {
    const a = emptyLog();
    const j = new FragmentJoiner();
    addNotification(a, j, "data", fragment(encodeEvent(0, 6, (1 << 24) | 0x222222), 0, 185)[0]);
    addNotification(a, j, "status", encodeStatus(5e6, { mv: 1, pct: 1, charging: false, state: 0, audio: false, backlog: 0, bootId: 0x222222 }));
    expect(a.boots).toHaveLength(0);
    // the app read the status first, then the stored boot event came
    const b = emptyLog();
    addNotification(b, new FragmentJoiner(), "status", encodeStatus(5e6, { mv: 1, pct: 1, charging: false, state: 0, audio: false, backlog: 0, bootId: 0x222222 }));
    addNotification(b, new FragmentJoiner(), "data", fragment(encodeEvent(0, 6, (1 << 24) | 0x222222), 0, 185)[0]);
    expect(b.boots).toHaveLength(0);
  });
  it("reads the firmware 0.3 status fields and still reads the short 0.2 status", () => {
    const d = decodeMessage(encodeStatus(9, { mv: 3990, pct: 77, charging: true, state: 1, audio: false, backlog: 12, bootId: 0x123456, resetReason: 4, health: 0x41 }));
    expect(d).toMatchObject({ type: "status", status: { batteryPct: 77, bootId: 0x123456, resetReason: 4, health: 0x41, lostMessages: 0 } });
    const old = decodeMessage(status(9));
    expect(old.type === "status" && old.status.bootId).toBeUndefined();
  });
  it("does not take stored (backlog) statuses for a restart", () => {
    const log = emptyLog();
    const j = new FragmentJoiner();
    addNotification(log, j, "status", status(90e6));
    const old = status(10e6);
    old[2] |= 1;
    addNotification(log, j, "status", old);
    expect(log.boots).toHaveLength(0);
    expect(splitLogByBoot(log)).toHaveLength(1);
  });
  it("fits one clock per restart", () => {
    const mk = (boot: number, appMs: number, deviceUs: number) => ({ boot, sentMs: appMs - 10, receivedMs: appMs + 10, deviceUs });
    const samples = [0, 30, 60, 90].map((s) => mk(0, 1e12 + s * 1000, (5000 + s * 1000) * 1000));
    samples.push(...[0, 30, 60].map((s) => mk(1, 1e12 + 200_000 + s * 1000, (1000 + s * 1000) * 1000)));
    const fits = fitClocksByBoot(samples);
    expect(fits).toHaveLength(2);
    expect(toAppMs(fits[0]!, 50_000_000)).toBeCloseTo(1e12 + 45_000, 0);
    expect(toAppMs(fits[1]!, 31_000_000)).toBeCloseTo(1e12 + 230_000, 0);
    // mixed together the fit is nonsense: this is what the split prevents
    expect(Math.abs(toAppMs(fitClock(samples), 50_000_000) - (1e12 + 45_000))).toBeGreaterThan(1000);
  });
  it("takes a wider rate window when asked (RC clock in light sleep)", () => {
    const rate = 1 + 600e-6;
    const samples = Array.from({ length: 10 }, (_, i) => ({ sentMs: i * 30000 - 5, receivedMs: i * 30000 + 5, deviceUs: i * 30000 * 1000 * rate }));
    expect(fitClock(samples).msPerUs).toBe(0.001);
    expect(fitClock(samples, { maxPpm: 2000 }).msPerUs).toBeCloseTo(0.001 / rate, 9);
  });
});

describe("raw log (C4)", () => {
  it("round-trips a walk through the compact form", () => {
    const raw = new RawLog();
    raw.add(encodeMetaRecord({ deviceId: "wt-é", walkthroughId: "w1" }));
    for (let i = 0; i < 9000; i++) raw.add(encodeRawRecord(RawKind.Data, encodeSensor(i * 1e5, still(20), 1000)));
    raw.add(encodeRawRecord(RawKind.Control, encodeReply(5e6, 11)));
    raw.add(encodeTimeSyncRecord({ token: 11, sentMs: 1.7e12 + 0.5, receivedMs: 1.7e12 + 20.25, boot: 0 }));
    const bytes = raw.toBytes();
    // 15 minutes of motion: about 13 bytes a sample, not about 200
    expect(bytes.length).toBeLessThan(180_000 * 16);
    const d = decodeRawLog(bytes);
    expect(d.truncated).toBe(false);
    expect(d.meta).toEqual({ deviceId: "wt-é", walkthroughId: "w1" });
    expect(d.log.imu.length).toBe(180_000);
    expect(d.log.imu[179_999].t).toBe(8999 * 1e5 + 19 * 5000);
    expect(d.log.replies).toEqual([{ t: 5e6, token: 11 }]);
    expect(d.timeSync).toEqual([{ token: 11, sentMs: 1.7e12 + 0.5, receivedMs: 1.7e12 + 20.25, boot: 0 }]);
    const light = decodeRawLog(bytes, { keepSamples: false });
    expect(light.log.imu.length).toBe(0);
    expect(light.log.counts!.imu).toBe(180_000);
  });
  it("keeps everything before a cut-off tail (the app died mid-write)", () => {
    const raw = new RawLog();
    for (let i = 0; i < 10; i++) raw.add(encodeRawRecord(RawKind.Data, encodeSensor(i * 1e5, still(20), 1000)));
    const bytes = raw.toBytes();
    for (const cut of [1, 2, 3, 50]) {
      const d = decodeRawLog(bytes.subarray(0, bytes.length - cut));
      expect(d.truncated).toBe(true);
      expect(d.log.imu.length).toBe(180);
    }
    expect(decodeRawLog(new Uint8Array(0)).log.imu.length).toBe(0);
    expect(decodeRawLog(Uint8Array.of(1, 2, 3, 4, 5)).truncated).toBe(true);
  });
});

describe("acknowledgement command (C2)", () => {
  it("encodes Ack without changing the other commands", () => {
    expect(Array.from(encodeCommand(Cmd.Ack, 0x1234))).toEqual([8, 0x34, 0x12]);
    expect(Array.from(encodeCommand(Cmd.Ack, 0))).toEqual([8, 0, 0]);
    // no seq: only switches acknowledged delivery on
    expect(Array.from(encodeCommand(Cmd.Ack))).toEqual([8]);
    expect(Array.from(encodeCommand(Cmd.SendBacklog))).toEqual([7]);
    expect(Array.from(encodeCommand(Cmd.Start, 0))).toEqual([1, 0]);
    expect(Array.from(encodeCommand(Cmd.TimeSync, 5))).toEqual([3, 5, 0, 0, 0]);
  });
});

const simDir = process.env.WT_SIM_DIR;
describe.skipIf(!simDir)("real simulator output", () => {
  it("decodes with no restarts, duplicates, gaps or bad messages, and survives the raw form", () => {
    const buf = readFileSync(join(simDir as string, "ble.bin"));
    const log = emptyLog();
    const j = new FragmentJoiner();
    const raw = new RawLog();
    const chars = ["data", "control", "status"] as const;
    for (let o = 0; o + 11 <= buf.length; ) {
      const len = buf.readUInt16LE(o + 9);
      const ch = chars[buf[o + 8]];
      const bytes = new Uint8Array(buf.buffer, buf.byteOffset + o + 11, len);
      const msg = ch === "data" ? j.push(bytes) : bytes;
      if (msg) {
        addMessage(log, decodeMessage(msg));
        raw.add(encodeRawRecord(RawKind[ch === "data" ? "Data" : ch === "control" ? "Control" : "Status"], msg));
      }
      o += 11 + len;
    }
    expect(log.imu.length).toBeGreaterThan(1000);
    expect(log.boots).toHaveLength(0);
    expect(log.badMessages).toBe(0);
    expect([j.duplicates, j.dropped, j.bad, j.missed]).toEqual([0, 0, 0, 0]);
    const again = decodeRawLog(raw.toBytes()).log;
    expect(again.imu.length).toBe(log.imu.length);
    expect(again.imu[again.imu.length - 1]).toEqual(log.imu[log.imu.length - 1]);
    expect(again.events).toEqual(log.events);
    expect(again.boots).toHaveLength(0);
  });
});
