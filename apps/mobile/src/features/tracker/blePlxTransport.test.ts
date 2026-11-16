import { describe, expect, it } from "vitest";
import { Cmd, TrackerSession, WT_UUID, encodeEvent, encodeReply, encodeStatus, fragment } from "@walkthrough/shared";
import { BlePlxTrackerTransport, base64ToBytes, bytesToBase64, type BleDeviceLike, type BleManagerLike } from "./blePlxTransport";

type Monitor = (error: unknown, c: { value: string | null } | null) => void;

/** A stand-in for react-native-ble-plx that behaves like the tracker's firmware around subscribing. */
function fakeBle(opts: { pairFails?: boolean } = {}) {
  const calls: string[] = [];
  const monitors = new Map<string, Monitor[]>();
  let encrypted = false;
  let stored: Uint8Array[] = [encodeEvent(1e6, 1), encodeEvent(2e6, 1)];
  let seq = 0;
  let removed = 0;
  const notify = (uuid: string, bytes: Uint8Array) => monitors.get(uuid)?.forEach((cb) => cb(null, { value: bytesToBase64(bytes) }));
  // firmware: stored data goes out once the link is encrypted, and is then deleted, heard or not
  const drain = () => {
    if (!encrypted) return;
    for (const m of stored) for (const p of fragment(m, seq++, 185)) notify(WT_UUID.data, p);
    stored = [];
  };
  const status = () => encodeStatus(3e6, { mv: 4000, pct: 77, charging: false, state: 0, audio: false, backlog: 0 });
  const device: BleDeviceLike = {
    id: "dev",
    name: "WT-1",
    rssi: -50,
    mtu: 247,
    discoverAllServicesAndCharacteristics: async () => device,
    requestMTU: async () => device,
    writeCharacteristicWithResponseForService: async (_s, _c, b64) => {
      const b = base64ToBytes(b64);
      calls.push(`write:${b[0]}`);
      if (b[0] === Cmd.TimeSync) notify(WT_UUID.control, encodeReply(4e6, new DataView(b.buffer).getUint32(1, true)));
    },
    readCharacteristicForService: async () => {
      calls.push("read:status");
      if (opts.pairFails) throw new Error("Pairing was cancelled");
      encrypted = true;
      drain();
      return { value: bytesToBase64(status()) };
    },
    monitorCharacteristicForService: (_s, ch, cb) => {
      calls.push(`monitor:${ch === WT_UUID.data ? "data" : ch === WT_UUID.control ? "control" : "status"}`);
      monitors.set(ch, [...(monitors.get(ch) ?? []), cb]);
      return {
        remove: () => {
          removed++;
          monitors.set(ch, (monitors.get(ch) ?? []).filter((x) => x !== cb));
        },
      };
    },
    onDisconnected: () => ({ remove: () => {} }),
    cancelConnection: async () => void calls.push("cancel"),
  };
  const manager: BleManagerLike = { startDeviceScan: () => {}, stopDeviceScan: () => {}, connectToDevice: async () => device };
  return { manager, calls, monitors, notify, removedCount: () => removed };
}

describe("real Bluetooth transport", () => {
  it("subscribes to DATA before the read that starts encryption, so stored data is not thrown away (C2)", async () => {
    const ble = fakeBle();
    const conn = await new BlePlxTrackerTransport(ble.manager).connect("dev");
    expect(ble.calls).toEqual(["monitor:data", "monitor:control", "monitor:status", "read:status"]);
    // the stored events arrived before anyone listened; they are handed to the first listener
    const session = new TrackerSession({ scan: () => () => {}, connect: async () => conn }, "dev", undefined, { syncEveryMs: 0 });
    await session.connect(conn);
    expect(session.events.map((e) => e.t)).toEqual([1e6, 2e6]);
    expect(session.timeSync).toHaveLength(5);
    expect(ble.calls[ble.calls.length - 1]).toBe(`write:${Cmd.SendBacklog}`);
    await session.close();
  });

  it("keeps one native subscription however many listeners there are (H7)", async () => {
    const ble = fakeBle();
    const conn = await new BlePlxTrackerTransport(ble.manager).connect("dev");
    const a: number[] = [];
    const b: number[] = [];
    const offA = conn.onNotify((ch, bytes) => ch === "data" && a.push(bytes[0]));
    conn.onNotify((ch, bytes) => ch === "data" && b.push(bytes[0]));
    expect(ble.monitors.get(WT_UUID.data)).toHaveLength(1);
    ble.notify(WT_UUID.data, fragment(encodeEvent(5e6, 1), 9, 185)[0]);
    offA();
    ble.notify(WT_UUID.data, fragment(encodeEvent(6e6, 1), 10, 185)[0]);
    expect(a.slice(-1)).toEqual([9]);
    expect(b.slice(-2)).toEqual([9, 10]);
    await conn.disconnect();
    expect(ble.removedCount()).toBe(3);
  });

  it("stamps the arrival time before decoding (M3)", async () => {
    const ble = fakeBle();
    let clock = 5000;
    const conn = await new BlePlxTrackerTransport(ble.manager, () => clock++).connect("dev");
    const stamps: (number | undefined)[] = [];
    conn.onNotify((_ch, _b, at) => stamps.push(at));
    const first = stamps.length;
    ble.notify(WT_UUID.status, encodeStatus(1, { mv: 1, pct: 1, charging: false, state: 0, audio: false, backlog: 0 }));
    expect(stamps.slice(0, first)).toEqual([5000, 5001]);
    expect(stamps[first]).toBe(5002);
  });

  it("lets go of the link when pairing fails", async () => {
    const ble = fakeBle({ pairFails: true });
    await expect(new BlePlxTrackerTransport(ble.manager).connect("dev")).rejects.toThrow("Pairing was cancelled");
    expect(ble.removedCount()).toBe(3);
    expect(ble.calls).toContain("cancel");
  });
});

describe("Bluetooth is asked for in Nightly only (C3)", () => {
  it("adds the iOS usage text and background mode and the Android permissions to the Nightly build, not the store build", async () => {
    const { readFileSync } = await import("node:fs");
    const { fileURLToPath } = await import("node:url");
    const { resolve } = await import("node:path");
    const { createRequire } = await import("node:module");
    const dir = resolve(fileURLToPath(import.meta.url), "../../../..");
    const base = JSON.parse(readFileSync(resolve(dir, "app.json"), "utf8")).expo;
    const make = createRequire(import.meta.url)(resolve(dir, "app.config.js")) as (a: { config: typeof base }) => typeof base;
    const was = process.env.EXPO_PUBLIC_RELEASE_CHANNEL;
    try {
      process.env.EXPO_PUBLIC_RELEASE_CHANNEL = "";
      const store = make({ config: base });
      expect(store.ios.infoPlist.NSBluetoothAlwaysUsageDescription).toBeUndefined();
      expect(JSON.stringify(store.android.permissions)).not.toContain("BLUETOOTH");
      process.env.EXPO_PUBLIC_RELEASE_CHANNEL = "nightly";
      const app = make({ config: base });
      expect(app.ios.infoPlist.NSBluetoothAlwaysUsageDescription).toMatch(/tracker/);
      expect(app.ios.infoPlist.UIBackgroundModes).toEqual(["audio", "bluetooth-central"]);
      expect(app.android.permissions).toEqual(expect.arrayContaining(["android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"]));
      expect(app.ios.infoPlist.NSCameraUsageDescription).toBe(base.ios.infoPlist.NSCameraUsageDescription);
      expect(JSON.stringify(app.plugins)).not.toContain("ble-plx");
    } finally {
      process.env.EXPO_PUBLIC_RELEASE_CHANNEL = was;
    }
  });
});
