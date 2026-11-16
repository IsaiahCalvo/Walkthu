// A pretend tracker that speaks the real WT-1 protocol. Used by tests, by the web demo (iPad
// Safari has no Web Bluetooth), and by the phone app until a development build adds Bluetooth.
import { ACC_LSB_PER_G, BARO_LSB_PER_HPA, GYR_LSB_PER_DPS, MsgType, WT_PROTO_VERSION } from "./protocol";
import type { Characteristic, FoundTracker, TrackerConnection, TrackerTransport } from "./pairing";

function header(type: number, t: number, len: number) {
  const b = new Uint8Array(12 + len);
  const v = new DataView(b.buffer);
  b[0] = type;
  b[1] = WT_PROTO_VERSION;
  v.setUint32(4, t % 2 ** 32, true);
  v.setUint32(8, Math.floor(t / 2 ** 32), true);
  return { b, v };
}
export function encodeStatus(t: number, s: { mv: number; pct: number; charging: boolean; state: 0 | 1 | 2; audio: boolean; backlog: number }) {
  const { b, v } = header(MsgType.Status, t, 16);
  v.setUint16(12, s.mv, true);
  b[14] = s.pct;
  b[15] = s.charging ? 1 : 0;
  b[16] = s.state;
  b[17] = s.audio ? 1 : 0;
  v.setUint16(18, 0x0002, true);
  v.setUint32(20, s.backlog, true);
  v.setUint32(24, 14000, true);
  return b;
}
export function encodeReply(t: number, token: number) {
  const { b, v } = header(MsgType.Reply, t, 8);
  b[12] = 3;
  b[13] = 1;
  v.setUint32(16, token, true);
  return b;
}
export function encodeEvent(t: number, code: number, arg = 0) {
  const { b, v } = header(MsgType.Event, t, 8);
  b[12] = code;
  v.setUint32(16, arg, true);
  return b;
}
/** acc m/s^2, gyr rad/s, one IMU sample per 5 ms; one pressure sample */
export function encodeSensor(t: number, imu: { acc: number[]; gyr: number[] }[], hPa: number) {
  const { b, v } = header(MsgType.Sensor, t, 16 + imu.length * 12 + 6);
  v.setUint16(12, 5000, true);
  b[14] = imu.length;
  b[15] = 0;
  v.setUint16(16, 10000, true);
  b[18] = 1;
  let o = 28;
  for (const s of imu) {
    for (let k = 0; k < 3; k++) v.setInt16(o + 2 * k, Math.round((s.acc[k] / 9.80665) * ACC_LSB_PER_G), true);
    for (let k = 0; k < 3; k++) v.setInt16(o + 6 + 2 * k, Math.round(((s.gyr[k] * 180) / Math.PI) * GYR_LSB_PER_DPS), true);
    o += 12;
  }
  v.setUint32(o, Math.round(hPa * BARO_LSB_PER_HPA), true);
  v.setInt16(o + 4, 2250, true);
  return b;
}
export function fragment(msg: Uint8Array, seq: number, mtu: number): Uint8Array[] {
  const room = mtu - 3 - 4;
  const count = Math.ceil(msg.length / room);
  const out: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const part = msg.subarray(i * room, (i + 1) * room);
    const p = new Uint8Array(4 + part.length);
    p[0] = seq & 0xff;
    p[1] = (seq >> 8) & 0xff;
    p[2] = i;
    p[3] = count;
    p.set(part, 4);
    out.push(p);
  }
  return out;
}

export type SimulatedOptions = { devices?: FoundTracker[]; pairFails?: boolean; tickMs?: number };

export class SimulatedTrackerTransport implements TrackerTransport {
  devices: FoundTracker[];
  identified: string | null = null;
  constructor(private opts: SimulatedOptions = {}) {
    this.devices = opts.devices ?? [
      { id: "sim-a1", name: "WT-1 A1C4", rssi: -48, batteryPct: 82, tracking: false },
      { id: "sim-77", name: "WT-1 77F0", rssi: -79, batteryPct: 40, tracking: false },
    ];
  }
  scan(onFound: (t: FoundTracker) => void) {
    let i = 0;
    const timer = setInterval(() => {
      const d = this.devices[i++ % this.devices.length];
      onFound({ ...d, rssi: d.rssi + Math.round(Math.random() * 4 - 2) });
    }, 150);
    return () => clearInterval(timer);
  }
  async connect(id: string): Promise<TrackerConnection> {
    const dev = this.devices.find((d) => d.id === id);
    if (!dev) throw new Error("Tracker not found. Is it switched on?");
    if (this.opts.pairFails) throw new Error("Pairing was cancelled");
    return new SimulatedConnection(this, dev, this.opts.tickMs ?? 100);
  }
}

class SimulatedConnection implements TrackerConnection {
  readonly mtu = 185;
  private notify = new Set<(ch: Characteristic, b: Uint8Array) => void>();
  private gone = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private seq = 0;
  private t0 = Date.now() - 3000;
  private tracking = false;
  private phase = 0;
  constructor(
    private transport: SimulatedTrackerTransport,
    readonly dev: FoundTracker,
    private tickMs: number,
  ) {
    this.id = dev.id;
  }
  readonly id: string;
  private nowUs() {
    return (Date.now() - this.t0) * 1000;
  }
  private send(ch: Characteristic, msg: Uint8Array) {
    const pkts = ch === "data" ? fragment(msg, this.seq++, this.mtu) : [msg];
    for (const p of pkts) for (const cb of this.notify) cb(ch, p);
  }
  private status() {
    return encodeStatus(this.nowUs(), { mv: 3990, pct: this.dev.batteryPct ?? 80, charging: false, state: this.tracking ? 1 : 0, audio: false, backlog: 0 });
  }
  async write(bytes: Uint8Array) {
    const cmd = bytes[0];
    if (cmd === 4) this.transport.identified = this.id;
    if (cmd === 3) {
      const tok = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1, true);
      setTimeout(() => this.send("control", encodeReply(this.nowUs(), tok)), 8);
    }
    if (cmd === 1 && !this.tracking) {
      this.tracking = true;
      this.send("data", encodeEvent(this.nowUs(), 2, 0));
      this.timer = setInterval(() => this.frame(), this.tickMs);
    }
    if (cmd === 2 && this.tracking) {
      this.tracking = false;
      if (this.timer) clearInterval(this.timer);
      this.send("data", encodeEvent(this.nowUs(), 3, 0));
    }
    if (cmd === 1 || cmd === 2 || cmd === 5) this.send("status", this.status());
  }
  private frame() {
    const t = this.nowUs() - 100000;
    const imu = [];
    for (let i = 0; i < 20; i++) {
      this.phase += 2 * Math.PI * 1.8 * 0.005;
      imu.push({ acc: [0.5 * Math.sin(this.phase), 9.80665 + 2.4 * Math.sin(this.phase), 0], gyr: [0, 0.05 * Math.sin(this.phase / 2), 0] });
    }
    this.send("data", encodeSensor(t, imu, 1013.2));
  }
  async readStatus() {
    return this.status();
  }
  onNotify(cb: (ch: Characteristic, b: Uint8Array) => void) {
    this.notify.add(cb);
    return () => this.notify.delete(cb);
  }
  onDisconnect(cb: () => void) {
    this.gone.add(cb);
    return () => this.gone.delete(cb);
  }
  /** test hook: pretend the link dropped */
  drop() {
    for (const cb of this.gone) cb();
  }
  async disconnect() {
    if (this.timer) clearInterval(this.timer);
    this.tracking = false;
  }
}
