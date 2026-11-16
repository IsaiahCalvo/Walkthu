import { describe, expect, it, vi } from "vitest";
import { Cmd, FragmentJoiner, decodeAdpcm, decodeMessage, encodeCommand } from "./protocol";
import { fitClock, toAppMs } from "./clock";
import { WallIndex, metresToPct, pctToMetres, type TrackerPlan } from "./plan";
import { detectFloors, detectMotion } from "./motion";
import { encodeEvent, encodeSensor, encodeStatus, fragment, SimulatedTrackerTransport } from "./simulated";
import { TrackerPairing, TrackerSession } from "./pairing";

const plan: TrackerPlan = { pxPerM: 36, pageW: 1600, pageH: 960, originPx: [80, 48], floorHeightM: 4, floors: [{ pageId: "p1", name: "Floor 1", level: 0 }], walls: [[0, 0, 10, 0]] };

describe("tracker protocol", () => {
  it("joins fragments and decodes a sensor message", () => {
    const imu = Array.from({ length: 20 }, (_, i) => ({ acc: [0, 0, 9.80665], gyr: [0.01 * i, 0, 0] }));
    const msg = encodeSensor(1_000_000, imu, 1013.25);
    const parts = fragment(msg, 7, 185);
    expect(parts.length).toBe(2);
    const j = new FragmentJoiner();
    expect(j.push(parts[0])).toBeNull();
    const whole = j.push(parts[1])!;
    const d = decodeMessage(whole);
    expect(d.type).toBe("sensor");
    if (d.type !== "sensor") return;
    expect(d.imu).toHaveLength(20);
    expect(d.imu[19].t).toBe(1_000_000 + 19 * 5000);
    expect(d.imu[0].acc[2]).toBeCloseTo(9.80665, 2);
    expect(d.imu[19].gyr[0]).toBeCloseTo(0.19, 2);
    expect(d.baro[0].hPa).toBeCloseTo(1013.25, 3);
  });
  it("drops a half message instead of gluing two together", () => {
    const j = new FragmentJoiner();
    const a = fragment(encodeSensor(0, Array.from({ length: 20 }, () => ({ acc: [0, 0, 9.8], gyr: [0, 0, 0] })), 1000), 1, 185);
    const b = fragment(encodeEvent(5, 1), 2, 185);
    j.push(a[0]);
    const ev = j.push(b[0]);
    expect(decodeMessage(ev!).type).toBe("event");
    expect(j.dropped).toBe(1);
  });
  it("decodes status and commands", () => {
    const d = decodeMessage(encodeStatus(9, { mv: 3990, pct: 77, charging: true, state: 1, audio: false, backlog: 12 }));
    expect(d).toMatchObject({ type: "status", status: { batteryPct: 77, charging: true, state: "tracking", firmware: "0.2", backlogBytes: 12 } });
    expect(Array.from(encodeCommand(Cmd.TimeSync, 0x01020304))).toEqual([3, 4, 3, 2, 1]);
    expect(Array.from(encodeCommand(Cmd.Start, 1))).toEqual([1, 1]);
  });
  it("decodes IMA ADPCM silence to silence", () => {
    expect(Array.from(decodeAdpcm(new Uint8Array(4), 8, 0, 0))).toEqual([0, 0, 0, 0, 0, 0, 0, 0].map((_, i) => (i === 0 ? 0 : 0)));
  });
});

describe("tracker clock", () => {
  it("fits offset and crystal drift from time syncs", () => {
    const drift = 1 + 30e-6;
    const samples = Array.from({ length: 12 }, (_, i) => {
      const appMs = 1e12 + i * 30000;
      const dev = (appMs - 1e12 + 5000) * 1000 * drift;
      return { sentMs: appMs - 15 - (i % 3) * 5, receivedMs: appMs + 15 + (i % 3) * 5, deviceUs: dev };
    });
    const fit = fitClock(samples);
    expect(Math.abs(toAppMs(fit, (100000 + 5000) * 1000 * drift) - (1e12 + 100000))).toBeLessThan(2);
  });
});

describe("tracker plan", () => {
  it("maps metres to page fractions and back", () => {
    const [x, y] = pctToMetres(plan, ...metresToPct(plan, 12.5, 7));
    expect(x).toBeCloseTo(12.5);
    expect(y).toBeCloseTo(7);
  });
  it("finds wall crossings", () => {
    const w = new WallIndex([[0, 0, 10, 0]]);
    expect(w.crosses(5, -1, 5, 1)).toBe(true);
    expect(w.crosses(11, -1, 11, 1)).toBe(false);
  });
});

describe("tracker motion", () => {
  const G = 9.80665;
  function walk(seconds: number, turnDegPerS = 0) {
    const imu = [];
    for (let i = 0; i < seconds * 200; i++) {
      const t = i * 5000;
      const walking = i > 400;
      const ph = 2 * Math.PI * 1.8 * (i / 200);
      imu.push({ t, acc: [0, 0, G + (walking ? 2.6 * Math.sin(ph) : 0)] as [number, number, number], gyr: [0, 0, walking ? (turnDegPerS * Math.PI) / 180 : 0] as [number, number, number] });
    }
    return imu;
  }
  it("counts steps and keeps heading straight", () => {
    const m = detectMotion(walk(12));
    expect(m.steps.length).toBeGreaterThan(16);
    expect(m.steps.length).toBeLessThan(20);
    expect(Math.abs(m.steps[m.steps.length - 1].yaw)).toBeLessThan(0.01);
  });
  it("follows a steady left turn", () => {
    const m = detectMotion(walk(12, 9));
    expect(m.steps[m.steps.length - 1].yaw).toBeGreaterThan(1.2);
  });
  it("finds an elevator ride from pressure alone", () => {
    const baro = [];
    for (let i = 0; i < 25 * 60; i++) {
      const t = i * 40000;
      const h = i < 500 ? 0 : i < 750 ? ((i - 500) / 250) * 4 : 4;
      baro.push({ t, hPa: 1013.25 * Math.pow(1 - 2.25577e-5 * h, 5.25588), tempC: 22 });
    }
    const f = detectFloors(baro, [], 4, 0);
    expect(f.changes).toHaveLength(1);
    expect(f.changes[0]).toMatchObject({ from: 0, to: 1, kind: "elevator" });
    expect(f.floorAt(55e6)).toBe(1);
  });
});

describe("tracker pairing and session", () => {
  it("scans, picks the closest, blinks it, pairs, and runs a session", async () => {
    vi.useFakeTimers();
    const transport = new SimulatedTrackerTransport({ tickMs: 100 });
    const pairing = new TrackerPairing(transport);
    pairing.startScan();
    await vi.advanceTimersByTimeAsync(400);
    const best = pairing.closest();
    expect(best?.id).toBe("sim-a1");
    await pairing.identify(best!);
    expect(transport.identified).toBe("sim-a1");
    await pairing.confirm();
    expect(pairing.state).toMatchObject({ step: "paired", status: { batteryPct: 82 } });
    const session = new TrackerSession(transport, "sim-a1");
    await session.connect(pairing.connection!);
    await vi.advanceTimersByTimeAsync(50);
    expect(session.timeSync.length).toBe(5);
    await session.start();
    await vi.advanceTimersByTimeAsync(1000);
    await session.stop();
    await vi.advanceTimersByTimeAsync(50);
    expect(session.log.imu.length).toBeGreaterThan(150);
    expect(session.log.events.map((e) => e.code)).toEqual(["start", "stop"]);
    expect(session.state).toBe("stopped");
    vi.useRealTimers();
  });
  it("reports a failed pairing", async () => {
    const pairing = new TrackerPairing(new SimulatedTrackerTransport({ pairFails: true }));
    await pairing.identify({ id: "sim-a1", name: "x", rssi: -40, batteryPct: 1, tracking: false });
    expect(pairing.state).toMatchObject({ step: "failed", reason: "Pairing was cancelled" });
  });
});
