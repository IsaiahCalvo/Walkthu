// Walkthru Tracker (WT-1) Bluetooth protocol, version 1. Mirrors firmware core/wt_proto.h.
// Module-purity rule: no React, Next, Expo or RN imports; runs on web, phone and server.

export const WT_PROTO_VERSION = 1;
export const WT_UUID = Object.freeze({
  service: "57540001-7472-6163-6b65-722d77743101",
  data: "57540002-7472-6163-6b65-722d77743101",
  control: "57540003-7472-6163-6b65-722d77743101",
  status: "57540004-7472-6163-6b65-722d77743101",
});

export const ACC_LSB_PER_G = 4096;
export const GYR_LSB_PER_DPS = 32.8;
export const MAG_UT_PER_LSB = 0.15;
export const BARO_LSB_PER_HPA = 4096;
const G = 9.80665;

export const MsgType = Object.freeze({ Sensor: 1, Radio: 2, Event: 3, Status: 4, Reply: 5, Audio: 6 } as const);
export const Cmd = Object.freeze({ Start: 1, Stop: 2, TimeSync: 3, Identify: 4, GetStatus: 5, SetAudio: 6, SendBacklog: 7 } as const);
export type Cmd = (typeof Cmd)[keyof typeof Cmd];
export type TrackerEventCode = "mark" | "start" | "stop" | "low-battery" | "backlog-done" | "boot";
const EVENT_CODES: Record<number, TrackerEventCode> = {
  1: "mark",
  2: "start",
  3: "stop",
  4: "low-battery",
  5: "backlog-done",
  6: "boot",
};

/** Device clock, microseconds since the device started. Kept as a JS number (exact up to 285 years). */
export type DeviceUs = number;

export type ImuSample = { t: DeviceUs; acc: [number, number, number]; gyr: [number, number, number] };
/** acc in m/s^2, gyr in rad/s, device axes */
export type MagSample = { t: DeviceUs; b: [number, number, number] }; // microtesla
export type BaroSample = { t: DeviceUs; hPa: number; tempC: number };
export type RadioSighting = { addr: string; rssi: number; channel: number };
export type RadioScan = { t: DeviceUs; kind: "wifi" | "ble"; seen: RadioSighting[] };
export type TrackerEvent = { t: DeviceUs; code: TrackerEventCode; arg: number };
export type TrackerStatus = {
  t: DeviceUs;
  batteryMv: number;
  batteryPct: number;
  charging: boolean;
  state: "idle" | "tracking" | "sleep-soon";
  audioOn: boolean;
  firmware: string;
  backlogBytes: number;
  flashFreeKb: number;
};
export type TimeSyncReply = { t: DeviceUs; token: number };
export type AudioBlock = { t: DeviceUs; sampleRate: number; pcm: Int16Array };

export type DecodedMessage =
  | { type: "sensor"; backlog: boolean; imu: ImuSample[]; mag: MagSample[]; baro: BaroSample[] }
  | { type: "radio"; backlog: boolean; scan: RadioScan }
  | { type: "event"; backlog: boolean; event: TrackerEvent }
  | { type: "status"; status: TrackerStatus }
  | { type: "reply"; reply: TimeSyncReply }
  | { type: "audio"; backlog: boolean; audio: AudioBlock }
  | { type: "unknown"; raw: Uint8Array };

function u64(v: DataView, o: number): number {
  return v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;
}
function hex(b: Uint8Array, o: number): string {
  // radios report addresses least-significant byte first; print the usual way
  return Array.from(b.subarray(o, o + 6))
    .reverse()
    .map((x) => x.toString(16).padStart(2, "0"))
    .join(":");
}

const ADPCM_INDEX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];
const ADPCM_STEP = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107,
  118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963,
  1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894,
  6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794,
  32767,
];
/** IMA ADPCM, low nibble first (same as firmware wt_adpcm.c). */
export function decodeAdpcm(bytes: Uint8Array, n: number, pred0: number, index0: number): Int16Array {
  const out = new Int16Array(n);
  let pred = pred0;
  let index = index0;
  for (let i = 0; i < n; i++) {
    const code = i % 2 === 0 ? bytes[i >> 1] & 15 : bytes[i >> 1] >> 4;
    const step = ADPCM_STEP[index];
    let dq = step >> 3;
    if (code & 4) dq += step;
    if (code & 2) dq += step >> 1;
    if (code & 1) dq += step >> 2;
    pred = Math.max(-32768, Math.min(32767, pred + (code & 8 ? -dq : dq)));
    index = Math.max(0, Math.min(88, index + ADPCM_INDEX[code]));
    out[i] = pred;
  }
  return out;
}

/** Decode one whole message (after fragments are joined). */
export function decodeMessage(msg: Uint8Array): DecodedMessage {
  if (msg.length < 12) return { type: "unknown", raw: msg };
  const v = new DataView(msg.buffer, msg.byteOffset, msg.byteLength);
  const type = msg[0];
  const backlog = (v.getUint16(2, true) & 1) === 1;
  const t = u64(v, 4);
  let o = 12;
  switch (type) {
    case MsgType.Sensor: {
      const imuPeriod = v.getUint16(o, true);
      const nImu = msg[o + 2];
      const nMag = msg[o + 3];
      const magPeriod = v.getUint16(o + 4, true);
      const nBaro = msg[o + 6];
      const magOff = v.getInt32(o + 8, true);
      const baroOff = v.getInt32(o + 12, true);
      o += 16;
      const imu: ImuSample[] = [];
      for (let i = 0; i < nImu; i++, o += 12) {
        const a = (k: number) => (v.getInt16(o + 2 * k, true) / ACC_LSB_PER_G) * G;
        const g = (k: number) => ((v.getInt16(o + 6 + 2 * k, true) / GYR_LSB_PER_DPS) * Math.PI) / 180;
        imu.push({ t: t + i * imuPeriod, acc: [a(0), a(1), a(2)], gyr: [g(0), g(1), g(2)] });
      }
      const mag: MagSample[] = [];
      for (let i = 0; i < nMag; i++, o += 6) {
        const m = (k: number) => v.getInt16(o + 2 * k, true) * MAG_UT_PER_LSB;
        mag.push({ t: t + magOff + i * magPeriod, b: [m(0), m(1), m(2)] });
      }
      const baro: BaroSample[] = [];
      for (let i = 0; i < nBaro; i++, o += 6) {
        baro.push({ t: t + baroOff + i * 40000, hPa: v.getUint32(o, true) / BARO_LSB_PER_HPA, tempC: v.getInt16(o + 4, true) / 100 });
      }
      return { type: "sensor", backlog, imu, mag, baro };
    }
    case MsgType.Radio: {
      const kind = msg[o] === 1 ? "wifi" : "ble";
      const n = msg[o + 1];
      o += 2;
      const seen: RadioSighting[] = [];
      for (let i = 0; i < n && o + 8 <= msg.length; i++, o += 8) {
        seen.push({ addr: hex(msg, o), rssi: v.getInt8(o + 6), channel: msg[o + 7] });
      }
      return { type: "radio", backlog, scan: { t, kind, seen } };
    }
    case MsgType.Event:
      return {
        type: "event",
        backlog,
        event: { t, code: EVENT_CODES[msg[o]] ?? "boot", arg: v.getUint32(o + 4, true) },
      };
    case MsgType.Status: {
      const fw = v.getUint16(o + 6, true);
      return {
        type: "status",
        status: {
          t,
          batteryMv: v.getUint16(o, true),
          batteryPct: msg[o + 2],
          charging: msg[o + 3] === 1,
          state: (["idle", "tracking", "sleep-soon"] as const)[msg[o + 4]] ?? "idle",
          audioOn: msg[o + 5] === 1,
          firmware: `${fw >> 8}.${fw & 0xff}`,
          backlogBytes: v.getUint32(o + 8, true),
          flashFreeKb: v.getUint32(o + 12, true),
        },
      };
    }
    case MsgType.Reply:
      return { type: "reply", reply: { t, token: v.getUint32(o + 4, true) } };
    case MsgType.Audio: {
      const rate = v.getUint16(o, true);
      const n = v.getUint16(o + 2, true);
      const pred = v.getInt16(o + 4, true);
      const idx = msg[o + 6];
      return { type: "audio", backlog, audio: { t, sampleRate: rate, pcm: decodeAdpcm(msg.subarray(o + 8), n, pred, idx) } };
    }
  }
  return { type: "unknown", raw: msg };
}

/** Joins DATA fragments (u16 seq | u8 index | u8 count | bytes) back into messages. */
export class FragmentJoiner {
  private seq = -1;
  private parts: Uint8Array[] = [];
  private count = 0;
  dropped = 0;
  push(pkt: Uint8Array): Uint8Array | null {
    if (pkt.length < 4) return null;
    const seq = pkt[0] | (pkt[1] << 8);
    const idx = pkt[2];
    const count = pkt[3];
    if (idx === 0) {
      if (this.parts.length) this.dropped++;
      this.seq = seq;
      this.parts = [];
      this.count = count;
    } else if (seq !== this.seq || idx !== this.parts.length) {
      this.dropped++;
      this.parts = [];
      this.seq = -1;
      return null;
    }
    this.parts.push(pkt.subarray(4));
    if (this.parts.length < this.count) return null;
    const len = this.parts.reduce((s, p) => s + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of this.parts) {
      out.set(p, o);
      o += p.length;
    }
    this.parts = [];
    this.seq = -1;
    return out;
  }
}

export function encodeCommand(cmd: Cmd, arg?: number): Uint8Array {
  switch (cmd) {
    case Cmd.TimeSync: {
      const b = new Uint8Array(5);
      b[0] = cmd;
      new DataView(b.buffer).setUint32(1, arg ?? 0, true);
      return b;
    }
    case Cmd.Start:
    case Cmd.SetAudio:
      return Uint8Array.of(cmd, arg ? 1 : 0);
    default:
      return Uint8Array.of(cmd);
  }
}

/** Everything a walk's tracker log holds once decoded. */
export type TrackerLog = {
  imu: ImuSample[];
  mag: MagSample[];
  baro: BaroSample[];
  radio: RadioScan[];
  events: TrackerEvent[];
  statuses: TrackerStatus[];
  replies: TimeSyncReply[];
  audio: AudioBlock[];
  droppedFragments: number;
};

export function emptyLog(): TrackerLog {
  return { imu: [], mag: [], baro: [], radio: [], events: [], statuses: [], replies: [], audio: [], droppedFragments: 0 };
}

/** Adds one notification (by characteristic) to a log. Backlog data may arrive late; logs are sorted by finishLog. */
export function addNotification(log: TrackerLog, joiner: FragmentJoiner, characteristic: "data" | "control" | "status", bytes: Uint8Array) {
  const msg = characteristic === "data" ? joiner.push(bytes) : bytes;
  if (!msg) return;
  const d = decodeMessage(msg);
  switch (d.type) {
    case "sensor":
      log.imu.push(...d.imu);
      log.mag.push(...d.mag);
      log.baro.push(...d.baro);
      break;
    case "radio":
      log.radio.push(d.scan);
      break;
    case "event":
      log.events.push(d.event);
      break;
    case "status":
      log.statuses.push(d.status);
      break;
    case "reply":
      log.replies.push(d.reply);
      break;
    case "audio":
      log.audio.push(d.audio);
      break;
  }
  log.droppedFragments = joiner.dropped;
}

export function finishLog(log: TrackerLog): TrackerLog {
  const by = <T extends { t: number }>(a: T[]) => a.sort((x, y) => x.t - y.t);
  by(log.imu);
  by(log.mag);
  by(log.baro);
  by(log.radio);
  by(log.events);
  by(log.audio);
  return log;
}
