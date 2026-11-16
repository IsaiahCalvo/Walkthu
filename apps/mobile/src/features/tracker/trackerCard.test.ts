import { describe, expect, it } from "vitest";
import {
  SimulatedTrackerTransport,
  TrackerPairing,
  TrackerSession,
  WT_UUID,
  emptyLog,
} from "@walkthrough/shared";
import { advertInfo, base64ToBytes, bytesToBase64 } from "./blePlxTransport";
import { trackerLogPayload } from "./trackerLogPayload";

describe("tracker Bluetooth adapter helpers", () => {
  it("round-trips base64 for every length", () => {
    for (let n = 0; n < 40; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) & 255);
      expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
    }
  });

  it("reads battery and tracking state from the advert", () => {
    const advert = bytesToBase64(Uint8Array.from([0xff, 0xff, 1, 82, 1, 0]));
    expect(advertInfo(advert)).toEqual({ batteryPct: 82, tracking: true });
    expect(advertInfo(null)).toEqual({ batteryPct: null, tracking: false });
  });

  it("uses the firmware's service id", () => {
    expect(WT_UUID.service).toBe("57540001-7472-6163-6b65-722d77743101");
  });
});

describe("tracker card flow (simulated tracker)", () => {
  it("pairs, tracks with the recording, and builds a log to save", async () => {
    const transport = new SimulatedTrackerTransport({ tickMs: 5 });
    const pairing = new TrackerPairing(transport);
    pairing.startScan();
    await new Promise((r) => setTimeout(r, 400));
    const closest = pairing.closest();
    expect(closest?.name).toBe("WT-1 A1C4");
    await pairing.identify(closest!);
    await pairing.confirm();
    expect(pairing.state.step).toBe("paired");

    const session = new TrackerSession(transport, closest!.id);
    await session.connect(pairing.connection!);
    expect(session.state).toBe("ready");
    await session.start();
    await new Promise((r) => setTimeout(r, 300));
    await session.stop();
    expect(session.log.imu.length).toBeGreaterThan(0);

    const payload = trackerLogPayload(closest!.id, session.log, session.timeSync, new Date("2026-11-16T12:00:00Z"));
    expect(payload.deviceId).toBe("sim-a1");
    expect(payload.timeSync.length).toBeGreaterThanOrEqual(5);
    expect(payload.log.audio).toEqual([]);
    expect(JSON.parse(JSON.stringify(payload)).version).toBe(1);
    await pairing.cancel();
  });

  it("keeps an empty log valid", () => {
    expect(trackerLogPayload("x", emptyLog(), []).log.imu).toEqual([]);
  });
});
