// Real-Bluetooth transport for the WT-1 tracker, written against the small part of
// react-native-ble-plx it needs. The package is NOT a dependency yet: it needs a
// development build (Expo Go can't load it), so the app passes a manager in only
// once that build exists. Until then the card uses SimulatedTrackerTransport.
import {
  WT_UUID,
  type Characteristic,
  type FoundTracker,
  type TrackerConnection,
  type TrackerTransport,
} from "@walkthrough/shared";

/** The react-native-ble-plx calls this adapter uses (Device and BleManager subsets). */
export type BleDeviceLike = {
  id: string;
  name: string | null;
  localName?: string | null;
  rssi: number | null;
  manufacturerData?: string | null;
  mtu: number;
  discoverAllServicesAndCharacteristics(): Promise<BleDeviceLike>;
  requestMTU(mtu: number): Promise<BleDeviceLike>;
  writeCharacteristicWithResponseForService(service: string, ch: string, base64: string): Promise<unknown>;
  readCharacteristicForService(service: string, ch: string): Promise<{ value: string | null }>;
  monitorCharacteristicForService(
    service: string,
    ch: string,
    cb: (error: unknown, c: { value: string | null } | null) => void,
  ): { remove(): void };
  onDisconnected(cb: () => void): { remove(): void };
  cancelConnection(): Promise<unknown>;
};
export type BleManagerLike = {
  startDeviceScan(
    uuids: string[] | null,
    options: { allowDuplicates?: boolean } | null,
    cb: (error: unknown, device: BleDeviceLike | null) => void,
  ): void;
  stopDeviceScan(): void;
  connectToDevice(id: string, options?: { requestMTU?: number }): Promise<BleDeviceLike>;
};

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += i + 1 < bytes.length ? B64[(n >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? B64[n & 63] : "=";
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/=+$/, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) |
      (B64.indexOf(clean[i + 1]) << 12) |
      ((B64.indexOf(clean[i + 2] ?? "A") & 63) << 6) |
      (B64.indexOf(clean[i + 3] ?? "A") & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/** The advert's manufacturer data (firmware ble.c): [0xFF, 0xFF, protocol version, battery %, state, 0]; state 1 = tracking. */
export function advertInfo(manufacturerData: string | null | undefined): { batteryPct: number | null; tracking: boolean } {
  if (!manufacturerData) return { batteryPct: null, tracking: false };
  const b = base64ToBytes(manufacturerData);
  if (b.length < 5) return { batteryPct: null, tracking: false };
  return { batteryPct: b[3] <= 100 ? b[3] : null, tracking: b[4] === 1 };
}

const CHARS: Record<Characteristic, string> = {
  data: WT_UUID.data,
  control: WT_UUID.control,
  status: WT_UUID.status,
};

export class BlePlxTrackerTransport implements TrackerTransport {
  constructor(private manager: BleManagerLike) {}

  scan(onFound: (t: FoundTracker) => void) {
    this.manager.startDeviceScan([WT_UUID.service], { allowDuplicates: true }, (error, device) => {
      if (error || !device) return;
      const name = device.localName ?? device.name ?? "WT-1";
      onFound({ id: device.id, name, rssi: device.rssi ?? -100, ...advertInfo(device.manufacturerData) });
    });
    return () => this.manager.stopDeviceScan();
  }

  async connect(id: string): Promise<TrackerConnection> {
    this.manager.stopDeviceScan();
    let device = await this.manager.connectToDevice(id, { requestMTU: 247 });
    device = await device.discoverAllServicesAndCharacteristics();
    // The tracker requires an encrypted link for everything except Identify. The
    // first encrypted read makes iOS/Android show their own "Pair" prompt.
    await device.readCharacteristicForService(WT_UUID.service, WT_UUID.status);
    const svc = WT_UUID.service;
    const d = device;
    return {
      id,
      mtu: d.mtu,
      write: async (bytes) => {
        await d.writeCharacteristicWithResponseForService(svc, WT_UUID.control, bytesToBase64(bytes));
      },
      readStatus: async () => base64ToBytes((await d.readCharacteristicForService(svc, WT_UUID.status)).value ?? ""),
      onNotify: (cb) => {
        const subs = (Object.keys(CHARS) as Characteristic[]).map((ch) =>
          d.monitorCharacteristicForService(svc, CHARS[ch], (err, c) => {
            if (!err && c?.value) cb(ch, base64ToBytes(c.value));
          }),
        );
        return () => subs.forEach((s) => s.remove());
      },
      onDisconnect: (cb) => {
        const sub = d.onDisconnected(cb);
        return () => sub.remove();
      },
      disconnect: async () => {
        await d.cancelConnection();
      },
    };
  }
}
