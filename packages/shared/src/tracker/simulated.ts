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
/** With bootId it is the longer firmware 0.3 status; without, the 0.2 one. */
export function encodeStatus(t: number, s: { mv: number; pct: number; charging: boolean; state: 0 | 1 | 2; audio: boolean; backlog: number; bootId?: number; resetReason?: number; health?: number }) {
  const { b, v } = header(MsgType.Status, t, s.bootId === undefined ? 16 : 30);
  if (s.bootId !== undefined) {
    b[28] = s.resetReason ?? 1;
    v.setUint16(30, s.health ?? 0, true);
    v.setUint32(36, s.bootId, true);
  }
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

type SimDevice = {
  info: FoundTracker;
  t0: number;
  tracking: boolean;
  seq: number;
  phase: number;
  timer: ReturnType<typeof setInterval> | null;
  /** DATA messages kept in flash, oldest first: made while nobody was listening, or sent but not acknowledged */
  stored: { seq: number; msg: Uint8Array; sent: boolean }[];
  bootId: number;
  resetReason: number;
  link: SimulatedConnection | null;
};

export class SimulatedTrackerTransport implements TrackerTransport {
  devices: FoundTracker[];
  identified: string | null = null;
  /** how many times connect() succeeded */
  connects = 0;
  private state = new Map<string, SimDevice>();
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
    const info = this.devices.find((d) => d.id === id);
    if (!info) throw new Error("Tracker not found. Is it switched on?");
    if (this.opts.pairFails) throw new Error("Pairing was cancelled");
    let dev = this.state.get(id);
    if (!dev) this.state.set(id, (dev = { info, t0: Date.now() - 3000, tracking: false, seq: 0, phase: 0, timer: null, stored: [], link: null, bootId: 0xa1c401, resetReason: 1 }));
    this.connects++;
    return (dev.link = new SimulatedConnection(this, dev, this.opts.tickMs ?? 100));
  }
  /** test hook: the Bluetooth link drops; the tracker keeps recording into its store */
  drop(id: string) {
    this.state.get(id)?.link?.drop();
  }
  /**
   * test hook: the tracker resets (crash, watchdog, brownout). Its clock starts again and it comes
   * back idle. Like firmware 0.3, what was in flash survives and the boot event queues behind it.
   */
  reboot(id: string, reason = 3) {
    const dev = this.state.get(id);
    if (!dev) return;
    if (dev.timer) clearInterval(dev.timer);
    dev.timer = null;
    dev.tracking = false;
    dev.t0 = Date.now();
    dev.bootId = (dev.bootId * 7 + 1) & 0xffffff;
    dev.resetReason = reason;
    dev.link?.drop();
    if (!dev.stored.length) dev.seq = 0;
    dev.stored.push({ seq: dev.seq++, msg: encodeEvent(0, 6, (reason << 24) | dev.bootId), sent: false });
  }
  /** test hook: how many DATA messages the tracker is still holding */
  storedCount(id: string) {
    return this.state.get(id)?.stored.length ?? 0;
  }
}

class SimulatedConnection implements TrackerConnection {
  readonly mtu = 185;
  private notify = new Set<(ch: Characteristic, b: Uint8Array) => void>();
  private gone = new Set<() => void>();
  private open = true;
  /** acknowledged delivery (Cmd.Ack) is on for this connection */
  private ackMode = false;
  constructor(
    private transport: SimulatedTrackerTransport,
    private dev: SimDevice,
    private tickMs: number,
  ) {
    this.id = dev.info.id;
  }
  readonly id: string;
  private nowUs() {
    return (Date.now() - this.dev.t0) * 1000;
  }
  private get current() {
    return this.dev.link ?? this;
  }
  private listening() {
    const link = this.current;
    return link.open && link.notify.size > 0 ? link : null;
  }
  private notifyAll(link: SimulatedConnection, ch: Characteristic, pkts: Uint8Array[]) {
    for (const p of pkts) for (const cb of [...link.notify]) cb(ch, p);
  }
  // Like firmware 0.3: every DATA message takes the next seq. It goes out only while the app is
  // subscribed and nothing older waits; otherwise it is stored. With Ack on, it is stored first
  // and kept until acknowledged.
  private send(ch: Characteristic, msg: Uint8Array) {
    const link = this.listening();
    if (ch !== "data") {
      if (link) this.notifyAll(link, ch, [msg]);
      return;
    }
    const dev = this.dev;
    const seq = dev.seq++ & 0xffff;
    const waiting = dev.stored.some((r) => !r.sent);
    if (link && !link.ackMode && !waiting) {
      this.notifyAll(link, ch, fragment(msg, seq, this.mtu));
      return;
    }
    if (dev.stored.length >= 20000) return;
    if (!(link?.ackMode)) msg[2] |= 1; // "backlog" flag
    dev.stored.push({ seq, msg, sent: false });
    if (link?.ackMode && !waiting) this.drain();
  }
  private drain() {
    const link = this.listening();
    if (!link) return;
    const dev = this.dev;
    const hadOld = dev.stored.some((r) => !r.sent && (r.msg[2] & 1) === 1);
    for (const r of dev.stored) {
      if (r.sent) continue;
      r.sent = true;
      this.notifyAll(link, "data", fragment(r.msg, r.seq, this.mtu));
    }
    if (!link.ackMode) dev.stored = [];
    if (hadOld) this.send("data", encodeEvent(this.nowUs(), 5, 0));
  }
  /** link gone: what was sent but not acknowledged goes out again next time, marked as backlog */
  private rewind() {
    for (const r of this.dev.stored) {
      r.sent = false;
      r.msg[2] |= 1;
    }
  }
  private status() {
    const dev = this.dev;
    return encodeStatus(this.nowUs(), {
      mv: 3990,
      pct: dev.info.batteryPct ?? 80,
      charging: false,
      state: dev.tracking ? 1 : 0,
      audio: false,
      backlog: dev.stored.length,
      bootId: dev.bootId,
      resetReason: dev.resetReason,
      health: this.current.ackMode ? 0x40 : 0,
    });
  }
  async write(bytes: Uint8Array) {
    if (!this.open) throw new Error("Tracker is not connected");
    const dev = this.dev;
    const cmd = bytes[0];
    if (cmd === 4) this.transport.identified = this.id;
    if (cmd === 3) {
      const tok = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1, true);
      setTimeout(() => this.send("control", encodeReply(this.nowUs(), tok)), 8);
    }
    if (cmd === 1 && !dev.tracking) {
      dev.tracking = true;
      this.send("data", encodeEvent(this.nowUs(), 2, 0));
      dev.timer = setInterval(() => this.frame(), this.tickMs);
    }
    if (cmd === 2 && dev.tracking) {
      dev.tracking = false;
      if (dev.timer) clearInterval(dev.timer);
      dev.timer = null;
      this.send("data", encodeEvent(this.nowUs(), 3, 0));
    }
    if (cmd === 7) this.drain();
    if (cmd === 8 && this.listening() === this) {
      this.ackMode = true;
      if (bytes.length >= 3) {
        const upTo = dev.stored.findIndex((r) => r.sent && r.seq === (bytes[1] | (bytes[2] << 8)));
        if (upTo >= 0) dev.stored.splice(0, upTo + 1);
      }
    }
    if (cmd === 1 || cmd === 2 || cmd === 5) this.send("status", this.status());
  }
  private frame() {
    const t = this.nowUs() - 100000;
    const imu = [];
    for (let i = 0; i < 20; i++) {
      this.dev.phase += 2 * Math.PI * 1.8 * 0.005;
      imu.push({ acc: [0.5 * Math.sin(this.dev.phase), 9.80665 + 2.4 * Math.sin(this.dev.phase), 0], gyr: [0, 0.05 * Math.sin(this.dev.phase / 2), 0] });
    }
    this.send("data", encodeSensor(t, imu, 1013.2));
  }
  async readStatus() {
    if (!this.open) throw new Error("Tracker is not connected");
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
    if (!this.open) return;
    this.open = false;
    if (this.dev.link === this) this.dev.link = null;
    this.rewind();
    for (const cb of [...this.gone]) cb();
  }
  async disconnect() {
    if (!this.open) return;
    this.open = false;
    if (this.dev.link === this) this.dev.link = null;
    this.rewind();
    // the app let go on purpose (cancel, close): the demo tracker stops too, so no timer is left running
    if (this.dev.timer) clearInterval(this.dev.timer);
    this.dev.timer = null;
    this.dev.tracking = false;
  }
}
