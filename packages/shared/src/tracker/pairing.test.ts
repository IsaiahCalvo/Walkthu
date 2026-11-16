import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Cmd, RAW_LOG_MAGIC, decodeRawLog, finishLog, splitLogByBoot } from "./protocol";
import { fitClocksByBoot } from "./clock";
import { TrackerSession, type Characteristic, type TrackerConnection, type TrackerTransport } from "./pairing";
import { SimulatedTrackerTransport, encodeReply, encodeStatus } from "./simulated";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const ID = "sim-a1";
async function tracking(opts: ConstructorParameters<typeof TrackerSession>[3] = {}) {
  const transport = new SimulatedTrackerTransport({ tickMs: 100 });
  const session = new TrackerSession(transport, ID, undefined, opts);
  await session.connect();
  await vi.advanceTimersByTimeAsync(50);
  await session.start();
  return { transport, session };
}
function uniqueTimes(session: TrackerSession) {
  const imu = session.log.imu;
  return { total: imu.length, unique: new Set(imu.map((s) => s.t)).size };
}

describe("session start-up order (C2)", () => {
  it("listens before anything that makes the tracker talk, then gives the go-ahead for stored data", async () => {
    const calls: string[] = [];
    let notify: ((ch: Characteristic, b: Uint8Array, at?: number) => void) | null = null;
    const conn: TrackerConnection = {
      id: "x",
      mtu: 185,
      write: async (b) => {
        calls.push(`write:${b[0]}`);
        if (b[0] === Cmd.TimeSync) notify?.("control", encodeReply(1e6, new DataView(b.buffer).getUint32(1, true)));
      },
      readStatus: async () => {
        calls.push("readStatus");
        return encodeStatus(1e6, { mv: 4000, pct: 90, charging: false, state: 0, audio: false, backlog: 0 });
      },
      onNotify: (cb) => {
        calls.push("onNotify");
        notify = cb;
        return () => {};
      },
      onDisconnect: () => {
        calls.push("onDisconnect");
        return () => {};
      },
      disconnect: async () => {},
    };
    const session = new TrackerSession({ scan: () => () => {}, connect: async () => conn }, "x", undefined, { syncEveryMs: 0 });
    await session.connect();
    expect(calls.slice(0, 3)).toEqual(["onNotify", "onDisconnect", "readStatus"]);
    expect(calls.slice(3)).toEqual(["write:3", "write:3", "write:3", "write:3", "write:3", `write:${Cmd.SendBacklog}`]);
    expect(session.state).toBe("ready");
    expect(session.status?.batteryPct).toBe(90);
    await session.ack(5);
    expect(calls).not.toContain(`write:${Cmd.Ack}`);
  });
  it("switches acknowledged delivery on before any data flows, when asked", async () => {
    const transport = new SimulatedTrackerTransport();
    const conn = await transport.connect(ID);
    const write = vi.spyOn(conn, "write");
    const session = new TrackerSession(transport, ID, undefined, { ackSaved: true, syncEveryMs: 0 });
    await session.connect(conn);
    expect(Array.from(write.mock.calls[0][0])).toEqual([Cmd.Ack]);
    expect(write.mock.calls[write.mock.calls.length - 1][0][0]).toBe(Cmd.SendBacklog);
    await session.close();
  });
  it("sends the optional Ack only when switched on", async () => {
    const { session } = await tracking({ ackSaved: true });
    const transport = new SimulatedTrackerTransport();
    const conn = await transport.connect(ID);
    const write = vi.spyOn(conn, "write");
    const s2 = new TrackerSession(transport, ID, undefined, { ackSaved: true, syncEveryMs: 0 });
    await s2.connect(conn);
    await s2.start();
    await vi.advanceTimersByTimeAsync(300);
    await s2.ack();
    const last = write.mock.calls[write.mock.calls.length - 1][0];
    expect(Array.from(last)).toEqual([Cmd.Ack, s2.lastDataSeq & 255, s2.lastDataSeq >> 8]);
    expect(s2.lastDataSeq).toBeGreaterThan(0);
    await session.close();
    await s2.close();
  });
});

describe("reconnect (H7)", () => {
  it("catches up on what the tracker stored while out of reach, with nothing twice", async () => {
    const { transport, session } = await tracking();
    await vi.advanceTimersByTimeAsync(1000);
    const realConnect = transport.connect.bind(transport);
    let fails = 2;
    vi.spyOn(transport, "connect").mockImplementation(async (id) => {
      if (fails-- > 0) throw new Error("Tracker not found. Is it switched on?");
      return realConnect(id);
    });
    transport.drop(ID);
    expect(session.state).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(2500);
    expect(session.state).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.state).toBe("tracking");
    await vi.advanceTimersByTimeAsync(1000);
    await session.stop();
    const { total, unique } = uniqueTimes(session);
    expect(total).toBe(unique);
    // 5 s of walk at 200 Hz, none lost to the drop
    expect(total).toBeGreaterThanOrEqual(900);
    expect(session.log.events.map((e) => e.code)).toEqual(["start", "backlog-done", "stop"]);
    expect(session.log.duplicatePackets).toBe(0);
  });
  it("runs one reconnect at a time when the link drops again part-way", async () => {
    const { transport, session } = await tracking();
    const realConnect = transport.connect.bind(transport);
    let flaky = 2;
    vi.spyOn(transport, "connect").mockImplementation(async (id) => {
      const conn = await realConnect(id);
      if (flaky-- > 0) {
        // drops during the time syncs, which is when the old code started a second loop
        const write = conn.write.bind(conn);
        let n = 0;
        conn.write = async (b) => {
          if (++n === 3) transport.drop(id);
          return write(b);
        };
      }
      return conn;
    });
    await vi.advanceTimersByTimeAsync(500);
    transport.drop(ID);
    transport.drop(ID);
    await vi.advanceTimersByTimeAsync(8000);
    expect(session.state).toBe("tracking");
    expect(transport.connects).toBe(1 + 3);
    await vi.advanceTimersByTimeAsync(1000);
    await session.stop();
    const { total, unique } = uniqueTimes(session);
    expect(total).toBe(unique);
    expect(session.log.duplicatePackets).toBe(0);
    expect(session.log.events.filter((e) => e.code === "start")).toHaveLength(1);
  });
  it("keeps trying while the tracker cannot be reached, and ignores a stale link", async () => {
    const { transport, session } = await tracking();
    const realConnect = transport.connect.bind(transport);
    let fails = 4;
    vi.spyOn(transport, "connect").mockImplementation(async (id) => {
      if (fails-- > 0) throw new Error("Tracker not found. Is it switched on?");
      return realConnect(id);
    });
    transport.drop(ID);
    await vi.advanceTimersByTimeAsync(5000);
    expect(session.state).toBe("reconnecting");
    await vi.advanceTimersByTimeAsync(10000);
    expect(session.state).toBe("tracking");
    await session.close();
    expect(session.state).toBe("stopped");
  });
});

describe("acknowledged delivery (C2)", () => {
  it("gets everything again after a drop when nothing was acknowledged, and logs it once", async () => {
    const { transport, session } = await tracking({ ackSaved: true });
    await vi.advanceTimersByTimeAsync(2000);
    expect(transport.storedCount(ID)).toBeGreaterThan(15);
    const before = session.counts.imu;
    transport.drop(ID);
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.state).toBe("tracking");
    expect(session.log.duplicatePackets).toBeGreaterThan(15);
    expect(session.counts.imu).toBeGreaterThanOrEqual(before);
    await session.stop();
    const { total, unique } = uniqueTimes(session);
    expect(total).toBe(unique);
    expect(session.events.filter((e) => e.code === "start")).toHaveLength(1);
    expect(session.log.missedMessages).toBe(0);
    await session.close();
  });
  it("lets the tracker forget what the app says it has saved", async () => {
    const { transport, session } = await tracking({ ackSaved: true });
    await vi.advanceTimersByTimeAsync(2000);
    const held = transport.storedCount(ID);
    await session.ack(session.lastDataSeq);
    expect(transport.storedCount(ID)).toBe(0);
    expect(held).toBeGreaterThan(15);
    await vi.advanceTimersByTimeAsync(500);
    transport.drop(ID);
    await vi.advanceTimersByTimeAsync(1000);
    // only the half second since the acknowledgement came again
    expect(session.log.duplicatePackets).toBeLessThanOrEqual(12);
    expect(session.log.duplicatePackets).toBeGreaterThan(0);
    await session.close();
  });
  it("keeps data stored before a reset with the old boot, though the reset is noticed first", async () => {
    const { transport, session } = await tracking({ ackSaved: true });
    await vi.advanceTimersByTimeAsync(2000);
    const before = session.counts.imu;
    transport.reboot(ID);
    await vi.advanceTimersByTimeAsync(3000);
    await session.stop();
    await vi.advanceTimersByTimeAsync(50);
    expect(session.boots).toHaveLength(1);
    expect(session.boots[0]).toMatchObject({ reason: 3 });
    const parts = splitLogByBoot(finishLog(session.log));
    expect(parts[0].imu.length).toBe(before);
    expect(parts[1].imu.length).toBeGreaterThan(400);
    // each part runs on one clock: times only go up, and the new boot starts near zero
    for (const p of parts) for (let i = 1; i < p.imu.length; i++) expect(p.imu[i].t).toBeGreaterThan(p.imu[i - 1].t);
    expect(parts[1].imu[0].t).toBeLessThan(1e6);
    expect(parts[0].imu[0].t).toBeGreaterThan(2e6);
    await session.close();
  });
});

describe("tracker reset mid-walk (H2)", () => {
  it("notices, sends Start again, and keeps the two boots apart", async () => {
    const { transport, session } = await tracking();
    await vi.advanceTimersByTimeAsync(2000);
    const before = session.counts.imu;
    transport.reboot(ID);
    await vi.advanceTimersByTimeAsync(3000);
    expect(session.state).toBe("tracking");
    expect(session.boots).toHaveLength(1);
    expect(session.boots[0].reason).toBe(3);
    expect(session.status?.state).toBe("tracking");
    await vi.advanceTimersByTimeAsync(2000);
    expect(session.counts.imu).toBeGreaterThan(before + 200);
    await session.stop();
    await vi.advanceTimersByTimeAsync(50);

    expect(session.events.filter((e) => e.code === "start")).toHaveLength(2);
    expect(new Set(session.timeSync.map((s) => s.boot))).toEqual(new Set([0, 1]));
    const log = finishLog(session.log);
    const parts = splitLogByBoot(log);
    expect(parts).toHaveLength(2);
    for (const p of parts) {
      expect(p.imu.length).toBeGreaterThan(200);
      for (let i = 1; i < p.imu.length; i++) expect(p.imu[i].t).toBeGreaterThan(p.imu[i - 1].t);
    }
    // each boot's replies pair only with that boot's app-side records
    const samples = session.timeSync.map((s) => ({ ...s, deviceUs: log.replies.find((r) => r.token === s.token)!.t }));
    const fits = fitClocksByBoot(samples);
    expect(fits).toHaveLength(2);
    expect(fits[0]!.worstRttMs).toBeLessThan(50);
    expect(Math.abs(fits[0]!.offsetMs - fits[1]!.offsetMs)).toBeGreaterThan(1000);
  });
  it("does not send Start again after a reset when the walk is not recording", async () => {
    const transport = new SimulatedTrackerTransport();
    const session = new TrackerSession(transport, ID);
    await session.connect();
    await vi.advanceTimersByTimeAsync(4000);
    transport.reboot(ID);
    await vi.advanceTimersByTimeAsync(3000);
    expect(session.state).toBe("ready");
    expect(session.boots).toHaveLength(1);
    expect(session.status?.state).toBe("idle");
    await session.close();
  });
});

describe("time sync through the walk (M3)", () => {
  it("syncs every 30 s while connected and stops when the walk stops", async () => {
    const { session } = await tracking();
    await vi.advanceTimersByTimeAsync(50);
    expect(session.timeSync).toHaveLength(5);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(session.timeSync.length).toBe(5 + 10);
    await session.stop();
    await vi.advanceTimersByTimeAsync(100);
    const n = session.timeSync.length;
    expect(n).toBe(5 + 10 + 1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(session.timeSync.length).toBe(n);
  });
  it("uses the time the transport stamped on arrival, not the time it got round to decoding", async () => {
    let notify: ((ch: Characteristic, b: Uint8Array, at?: number) => void) | null = null;
    let clock = 1000;
    const conn: TrackerConnection = {
      id: "x",
      mtu: 185,
      write: async (b) => {
        if (b[0] !== Cmd.TimeSync) return;
        const stamped = clock + 20;
        clock += 500; // the JS thread was busy before the callback ran
        notify?.("control", encodeReply(1e6, new DataView(b.buffer).getUint32(1, true)), stamped);
      },
      readStatus: async () => encodeStatus(1e6, { mv: 4000, pct: 90, charging: false, state: 0, audio: false, backlog: 0 }),
      onNotify: (cb) => ((notify = cb), () => {}),
      onDisconnect: () => () => {},
      disconnect: async () => {},
    };
    const transport: TrackerTransport = { scan: () => () => {}, connect: async () => conn };
    const session = new TrackerSession(transport, "x", () => clock, { syncEveryMs: 0 });
    await session.connect();
    expect(session.timeSync).toHaveLength(5);
    for (const s of session.timeSync) expect(s.receivedMs - s.sentMs).toBe(20);
  });
});

describe("a long walk stays small and is saved as it goes (C4)", () => {
  it("tells listeners a few times a second, not once per packet", async () => {
    const { session } = await tracking();
    let calls = 0;
    session.onChange(() => calls++);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(session.counts.imu).toBeGreaterThan(1900);
    expect(calls).toBeGreaterThan(20);
    expect(calls).toBeLessThanOrEqual(41);
    const at = calls;
    await session.stop();
    expect(calls).toBe(at + 1);
  });
  it("hands every record to the saver, and the saved bytes rebuild the same log", async () => {
    const saved: Uint8Array[] = [RAW_LOG_MAGIC];
    const { transport, session } = await tracking({ onRaw: (r) => saved.push(r.slice()) });
    await vi.advanceTimersByTimeAsync(1500);
    transport.reboot(ID);
    await vi.advanceTimersByTimeAsync(4000);
    await session.stop();
    await vi.advanceTimersByTimeAsync(50);
    const file = new Uint8Array(saved.reduce((n, r) => n + r.length, 0));
    saved.reduce((o, r) => (file.set(r, o), o + r.length), 0);
    const back = decodeRawLog(file);
    expect(back.truncated).toBe(false);
    expect(back.log.imu.length).toBe(session.counts.imu);
    expect(back.log.imu).toEqual(session.log.imu);
    expect(back.log.boots).toEqual(session.boots);
    expect(back.timeSync).toEqual(session.timeSync);
    // about 13 bytes a motion sample in memory, against about 200 as objects
    expect(session.raw.bytes / session.counts.imu).toBeLessThan(20);
  });
});
