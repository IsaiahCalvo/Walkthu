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
// Ack (8) is optional (firmware 0.3 and later): "the app has safely stored every DATA message up to
// this msg_seq". Older firmware ignores it, so protocol v1 stays compatible.
export const Cmd = Object.freeze({ Start: 1, Stop: 2, TimeSync: 3, Identify: 4, GetStatus: 5, SetAudio: 6, SendBacklog: 7, Ack: 8 } as const);
export type Cmd = (typeof Cmd)[keyof typeof Cmd];
export type TrackerEventCode = "mark" | "start" | "stop" | "low-battery" | "backlog-done" | "boot" | "unknown";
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
  /** firmware 0.3 and later only */
  resetReason?: number;
  power?: number;
  /** WT_HEALTH_* bits (firmware wt_proto.h) */
  health?: number;
  i2cErrors?: number;
  imuOverflows?: number;
  /** random per start-up; a different value means the tracker restarted */
  bootId?: number;
  /** DATA messages the tracker itself had to drop (store full) */
  lostMessages?: number;
};
export type TimeSyncReply = { t: DeviceUs; token: number };
export type AudioBlock = { t: DeviceUs; sampleRate: number; pcm: Int16Array };

export type DecodedMessage =
  | { type: "sensor"; backlog: boolean; imu: ImuSample[]; mag: MagSample[]; baro: BaroSample[] }
  | { type: "radio"; backlog: boolean; scan: RadioScan }
  | { type: "event"; backlog: boolean; event: TrackerEvent }
  | { type: "status"; backlog?: boolean; status: TrackerStatus }
  | { type: "reply"; backlog?: boolean; reply: TimeSyncReply }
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
  n = Math.max(0, Math.min(n, bytes.length * 2));
  const out = new Int16Array(n);
  let pred = pred0;
  let index = Math.max(0, Math.min(88, index0 | 0));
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

/** Decode one whole message (after fragments are joined). Never throws: bad bytes come back as "unknown". */
export function decodeMessage(msg: Uint8Array): DecodedMessage {
  try {
    return decodeChecked(msg);
  } catch {
    return { type: "unknown", raw: msg };
  }
}

function decodeChecked(msg: Uint8Array): DecodedMessage {
  const unknown: DecodedMessage = { type: "unknown", raw: msg };
  if (!msg || msg.length < 12) return unknown;
  const v = new DataView(msg.buffer, msg.byteOffset, msg.byteLength);
  const type = msg[0];
  const backlog = (v.getUint16(2, true) & 1) === 1;
  const t = u64(v, 4);
  let o = 12;
  const has = (n: number) => o + n <= msg.length;
  switch (type) {
    case MsgType.Sensor: {
      if (!has(16)) return unknown;
      const imuPeriod = v.getUint16(o, true);
      const nImu = msg[o + 2];
      const nMag = msg[o + 3];
      const magPeriod = v.getUint16(o + 4, true);
      const nBaro = msg[o + 6];
      const magOff = v.getInt32(o + 8, true);
      const baroOff = v.getInt32(o + 12, true);
      o += 16;
      // a length that does not match the counts means a cut or corrupt message; half of it is worse than none
      if (!has(nImu * 12 + nMag * 6 + nBaro * 6)) return unknown;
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
      if (!has(2)) return unknown;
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
      if (!has(8)) return unknown;
      return {
        type: "event",
        backlog,
        event: { t, code: EVENT_CODES[msg[o]] ?? "unknown", arg: v.getUint32(o + 4, true) },
      };
    case MsgType.Status: {
      if (!has(16)) return unknown;
      const fw = v.getUint16(o + 6, true);
      const more = has(30)
        ? {
            resetReason: msg[o + 16],
            power: msg[o + 17],
            health: v.getUint16(o + 18, true),
            i2cErrors: v.getUint16(o + 20, true),
            imuOverflows: v.getUint16(o + 22, true),
            bootId: v.getUint32(o + 24, true),
            lostMessages: v.getUint16(o + 28, true),
          }
        : {};
      return {
        type: "status",
        backlog,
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
          ...more,
        },
      };
    }
    case MsgType.Reply:
      if (!has(8)) return unknown;
      return { type: "reply", backlog, reply: { t, token: v.getUint32(o + 4, true) } };
    case MsgType.Audio: {
      if (!has(8)) return unknown;
      const rate = v.getUint16(o, true);
      const n = v.getUint16(o + 2, true);
      const pred = v.getInt16(o + 4, true);
      const idx = msg[o + 6];
      return { type: "audio", backlog, audio: { t, sampleRate: rate, pcm: decodeAdpcm(msg.subarray(o + 8), n, pred, idx) } };
    }
  }
  return unknown;
}

/** How many recent messages are remembered for spotting one sent twice (minutes of a walk). */
const DEDUPE_WINDOW = 4096;

function fnv(bytes: Uint8Array, h = 0x811c9dc5): number {
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return h >>> 0;
}

/**
 * Joins DATA fragments (u16 seq | u8 index | u8 count | bytes) back into messages. Never throws.
 * Counts what went wrong: `dropped` (messages lost part-way), `missed` (whole messages that never
 * came, from gaps in seq), `duplicates` (the same packet or message delivered twice), `bad`
 * (packets that are not fragments at all).
 */
export class FragmentJoiner {
  private seq = -1;
  private parts: Uint8Array[] = [];
  private count = 0;
  private prevSeq = -1;
  private skipSeq = -1;
  private lastPkt = -1;
  private lastPktLen = -1;
  private done = new Set<string>();
  private doneOrder: string[] = [];
  dropped = 0;
  missed = 0;
  duplicates = 0;
  bad = 0;
  /** seq of the newest whole message, or -1 */
  lastSeq = -1;
  /**
   * The tracker restarted, so seq may start from 0 again: do not count that jump as lost messages.
   * What has already arrived is still remembered, because a restarted tracker can send again
   * what it had not been told was saved.
   */
  reset() {
    if (this.parts.length) this.dropped++;
    this.parts = [];
    this.seq = this.prevSeq = this.skipSeq = this.lastPkt = -1;
  }
  private abandon(seq: number) {
    this.dropped++;
    this.parts = [];
    this.seq = -1;
    this.skipSeq = seq;
  }
  push(pkt: Uint8Array): Uint8Array | null {
    if (!pkt || pkt.length < 4) {
      this.bad++;
      return null;
    }
    const seq = pkt[0] | (pkt[1] << 8);
    const idx = pkt[2];
    const count = pkt[3];
    if (count === 0 || idx >= count) {
      this.bad++;
      return null;
    }
    // two subscriptions on one link hand every packet over twice, back to back
    const h = fnv(pkt);
    if (h === this.lastPkt && pkt.length === this.lastPktLen) {
      this.duplicates++;
      return null;
    }
    this.lastPkt = h;
    this.lastPktLen = pkt.length;
    if (idx === 0) {
      if (this.parts.length) this.dropped++;
      if (this.prevSeq >= 0) {
        const gap = (seq - this.prevSeq - 1) & 0xffff;
        if (gap < 0x8000) this.missed += gap;
      }
      this.prevSeq = seq;
      this.skipSeq = -1;
      this.seq = seq;
      this.parts = [];
      this.count = count;
    } else if (seq === this.skipSeq) {
      return null; // rest of a message already counted as dropped
    } else if (seq !== this.seq || idx !== this.parts.length || count !== this.count) {
      if (seq !== this.seq && this.parts.length) this.dropped++;
      if (seq !== this.seq && this.prevSeq >= 0) {
        const gap = (seq - this.prevSeq - 1) & 0xffff;
        if (gap > 0 && gap < 0x8000) this.missed += gap;
      }
      if (seq !== this.seq) this.prevSeq = seq;
      this.abandon(seq);
      return null;
    }
    const part = pkt.subarray(4);
    this.parts.push(pkt.subarray(4));
    if (this.parts.length < this.count) return null;
    const parts = this.parts;
    this.parts = [];
    this.seq = -1;
    let out = parts[0];
    if (parts.length > 1) {
      out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
      let o = 0;
      for (const p of parts) {
        out.set(p, o);
        o += p.length;
      }
    }
    // The tracker sends a message again (same seq, type and time, "backlog" flag now set) when
    // it was not told the first copy was saved. seq alone repeats every 65536 messages and
    // after some restarts, so all three must match.
    const key = out.length >= 12 ? `${seq}:${out[0]}:${out[4] | (out[5] << 8) | (out[6] << 16)}:${out[7] | (out[8] << 8) | (out[9] << 16)}:${out[10] | (out[11] << 8)}` : `${seq}:${fnv(out)}`;
    if (this.done.has(key)) {
      this.duplicates++;
      return null;
    }
    this.done.add(key);
    this.doneOrder.push(key);
    if (this.doneOrder.length > DEDUPE_WINDOW) this.done.delete(this.doneOrder.shift()!);
    this.lastSeq = seq;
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
    case Cmd.Ack:
      // without a seq it only switches acknowledged delivery on for this connection
      return arg === undefined ? Uint8Array.of(cmd) : Uint8Array.of(cmd, arg & 0xff, (arg >> 8) & 0xff);
    default:
      return Uint8Array.of(cmd);
  }
}

type LogCounts = { imu: number; mag: number; baro: number; radio: number; events: number; statuses: number; replies: number; audio: number };
/**
 * A tracker restart seen inside one log. The device clock starts from zero again, so times before
 * and after must never be compared or fitted together. `at` says how many items of each kind
 * arrived before the restart.
 */
export type TrackerBoot = {
  t: DeviceUs;
  /** wt_reset_t from the boot event (1 power on, 3 crash, 4 watchdog, 5 brownout...), when one came */
  reason: number | null;
  /** the tracker's random id for this start-up, when it sent one */
  id: number | null;
  at: LogCounts;
};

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
  /** restarts seen mid-log, oldest first; empty or absent when the tracker never restarted */
  boots?: TrackerBoot[];
  /** how many of each kind arrived (equal to the array lengths unless samples were not kept) */
  counts?: LogCounts;
  missedMessages?: number;
  duplicatePackets?: number;
  /** messages that could not be decoded */
  badMessages?: number;
};

const zeroCounts = (): LogCounts => ({ imu: 0, mag: 0, baro: 0, radio: 0, events: 0, statuses: 0, replies: 0, audio: 0 });

export function emptyLog(): TrackerLog {
  return {
    imu: [],
    mag: [],
    baro: [],
    radio: [],
    events: [],
    statuses: [],
    replies: [],
    audio: [],
    droppedFragments: 0,
    boots: [],
    counts: zeroCounts(),
    missedMessages: 0,
    duplicatePackets: 0,
    badMessages: 0,
  };
}

// Restart detection state per log. Kept off the log object so saved logs stay plain data.
const bootWatch = new WeakMap<TrackerLog, { maxT: number; awaitingEvent: boolean; idPending: boolean; bootId: number | null }>();
/** A live status or reply this far behind the newest one means the device clock restarted. */
const CLOCK_BACK_US = 1_000_000;
const DATA_KINDS = ["imu", "mag", "baro", "radio", "events", "audio"] as const;

/**
 * Adds one decoded message to a log and returns true when it shows the tracker restarted.
 * With keepSamples false the bulky kinds (motion, pressure, radio, audio) are only counted,
 * which is what a live session wants: the raw bytes are the real record (see RawLog).
 *
 * A restart shows up three ways, whichever comes first: a status with a new boot id (firmware
 * 0.3), a live status or reply whose device time jumped back, or the boot event. Statuses and
 * replies are cut where the first sign came. DATA is cut at the boot event when there is one:
 * the tracker sends DATA in order, so data it stored before the restart arrives ahead of that
 * event even though the restart is already known.
 */
export function addMessage(log: TrackerLog, d: DecodedMessage, keepSamples = true): boolean {
  const counts = (log.counts ??= {
    imu: log.imu.length,
    mag: log.mag.length,
    baro: log.baro.length,
    radio: log.radio.length,
    events: log.events.length,
    statuses: log.statuses.length,
    replies: log.replies.length,
    audio: log.audio.length,
  });
  let w = bootWatch.get(log);
  if (!w) bootWatch.set(log, (w = { maxT: -Infinity, awaitingEvent: false, idPending: false, bootId: null }));
  const boots = (log.boots ??= []);
  let booted = false;
  const boot = (t: number, reason: number | null, id: number | null) => {
    boots.push({ t, reason, id, at: { ...counts } });
    w.maxT = -Infinity;
    booted = true;
  };
  if (d.type === "event" && d.event.code === "boot") {
    const reason = d.event.arg >>> 24;
    const id = d.event.arg & 0xffffff;
    const last = boots[boots.length - 1];
    const nothingYet = !Object.values(counts).some((n) => n > 0);
    if (w.awaitingEvent && last) {
      last.reason = reason;
      last.id ??= id;
      for (const k of DATA_KINDS) last.at[k] = counts[k];
    } else if (w.bootId !== id && !nothingYet) {
      boot(d.event.t, reason, id);
    }
    // otherwise it is the start-up this log already belongs to, not a restart
    w.awaitingEvent = w.idPending = false;
    w.bootId = id;
  } else if ((d.type === "status" || d.type === "reply") && !d.backlog) {
    // stored (backlog) messages carry old times by design; only live ones show the clock
    const t = d.type === "status" ? d.status.t : d.reply.t;
    const id = d.type === "status" ? d.status.bootId : undefined;
    const last = boots[boots.length - 1];
    if (id !== undefined && w.idPending && last) {
      // the restart was already seen from the clock; this only names it
      last.id = id;
      last.reason ??= d.type === "status" ? (d.status.resetReason ?? null) : null;
      w.idPending = false;
    } else if (id !== undefined && w.bootId !== null ? id !== w.bootId : t + CLOCK_BACK_US < w.maxT) {
      boot(t, d.type === "status" ? (d.status.resetReason ?? null) : null, id ?? null);
      w.awaitingEvent = true;
      w.idPending = id === undefined;
    }
    if (id !== undefined) w.bootId = id;
    w.maxT = Math.max(w.maxT, t);
  }
  switch (d.type) {
    case "sensor":
      counts.imu += d.imu.length;
      counts.mag += d.mag.length;
      counts.baro += d.baro.length;
      if (keepSamples) {
        for (const s of d.imu) log.imu.push(s);
        for (const s of d.mag) log.mag.push(s);
        for (const s of d.baro) log.baro.push(s);
      }
      break;
    case "radio":
      counts.radio++;
      if (keepSamples) log.radio.push(d.scan);
      break;
    case "event":
      counts.events++;
      log.events.push(d.event);
      break;
    case "status":
      counts.statuses++;
      log.statuses.push(d.status);
      break;
    case "reply":
      counts.replies++;
      log.replies.push(d.reply);
      break;
    case "audio":
      counts.audio++;
      if (keepSamples) log.audio.push(d.audio);
      break;
    case "unknown":
      log.badMessages = (log.badMessages ?? 0) + 1;
      break;
  }
  return booted;
}

/** Adds one notification (by characteristic) to a log. Never throws. Backlog data may arrive late; logs are sorted by finishLog. */
export function addNotification(log: TrackerLog, joiner: FragmentJoiner, characteristic: "data" | "control" | "status", bytes: Uint8Array): DecodedMessage | null {
  const msg = characteristic === "data" ? joiner.push(bytes) : bytes;
  let d: DecodedMessage | null = null;
  if (msg) {
    d = decodeMessage(msg);
    if (addMessage(log, d)) joiner.reset();
  }
  log.droppedFragments = joiner.dropped;
  log.missedMessages = joiner.missed;
  log.duplicatePackets = joiner.duplicates;
  return d;
}

const SAMPLE_KEYS = ["imu", "mag", "baro", "radio", "events", "audio"] as const;

/** Sorts by device time. Each restart has its own clock, so sorting never crosses a restart. */
export function finishLog(log: TrackerLog): TrackerLog {
  const boots = log.boots ?? [];
  for (const k of SAMPLE_KEYS) {
    const arr = log[k] as { t: number }[];
    if (!boots.length) {
      arr.sort((x, y) => x.t - y.t);
      continue;
    }
    const cuts = [0, ...boots.map((b) => Math.min(b.at[k], arr.length)), arr.length];
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] - cuts[i] < 2) continue;
      const part = arr.slice(cuts[i], cuts[i + 1]).sort((x, y) => x.t - y.t);
      for (let j = 0; j < part.length; j++) arr[cuts[i] + j] = part[j];
    }
  }
  return log;
}

/**
 * One log per tracker restart, oldest first (a single log when it never restarted). Fit one clock
 * per part: match `replies` to the app's time-sync records by token.
 */
export function splitLogByBoot(log: TrackerLog): TrackerLog[] {
  const boots = log.boots ?? [];
  if (!boots.length) return [log];
  const keys = ["imu", "mag", "baro", "radio", "events", "statuses", "replies", "audio"] as const;
  const out: TrackerLog[] = [];
  for (let i = 0; i <= boots.length; i++) {
    const part = emptyLog();
    for (const k of keys) {
      const arr = log[k] as unknown[];
      const from = i === 0 ? 0 : Math.min(boots[i - 1].at[k], arr.length);
      const to = i === boots.length ? arr.length : Math.min(boots[i].at[k], arr.length);
      (part[k] as unknown[]) = arr.slice(from, to);
      part.counts![k] = Math.max(0, to - from);
    }
    out.push(part);
  }
  out[0].droppedFragments = log.droppedFragments;
  return out;
}

// ---- Raw log: the compact, crash-safe record of a walk ----
// Decoded samples cost about 200 bytes each as JS objects (300 MB for a 2-hour walk). The wire
// bytes cost 12. So a session keeps and saves the joined messages as they came, and decodes
// only when someone analyses the walk.
// File layout: "WTL1", then records of u8 kind | u16 length (little-endian) | payload.

export const RAW_LOG_MAGIC = Uint8Array.of(0x57, 0x54, 0x4c, 0x31);
export const RawKind = Object.freeze({ Data: 0, Control: 1, Status: 2, TimeSync: 3, Meta: 4 } as const);
export type RawKind = (typeof RawKind)[keyof typeof RawKind];
export type AppTimeSync = { token: number; sentMs: number; receivedMs: number; boot?: number };

export function encodeRawRecord(kind: RawKind, payload: Uint8Array): Uint8Array {
  const n = Math.min(payload.length, 0xffff);
  const b = new Uint8Array(3 + n);
  b[0] = kind;
  b[1] = n & 0xff;
  b[2] = n >> 8;
  b.set(n === payload.length ? payload : payload.subarray(0, n), 3);
  return b;
}
export function encodeTimeSyncRecord(s: AppTimeSync): Uint8Array {
  const p = new Uint8Array(22);
  const v = new DataView(p.buffer);
  v.setUint32(0, s.token, true);
  v.setFloat64(4, s.sentMs, true);
  v.setFloat64(12, s.receivedMs, true);
  v.setUint16(20, s.boot ?? 0, true);
  return encodeRawRecord(RawKind.TimeSync, p);
}
export function encodeMetaRecord(meta: Record<string, unknown>): Uint8Array {
  // plain ASCII JSON, so the phone needs no TextEncoder or TextDecoder
  const json = JSON.stringify(meta).replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
  return encodeRawRecord(RawKind.Meta, Uint8Array.from(json, (c) => c.charCodeAt(0)));
}

/** Append-only store of raw records in 64 KB blocks (no per-sample objects, no big re-allocations). */
export class RawLog {
  private blocks: Uint8Array[] = [];
  private used = 0;
  bytes = 0;
  records = 0;
  add(record: Uint8Array) {
    let last = this.blocks[this.blocks.length - 1];
    if (!last || this.used + record.length > last.length) {
      if (last) this.blocks[this.blocks.length - 1] = last.subarray(0, this.used);
      last = new Uint8Array(Math.max(65536, record.length));
      this.blocks.push(last);
      this.used = 0;
    }
    last.set(record, this.used);
    this.used += record.length;
    this.bytes += record.length;
    this.records++;
  }
  /** the whole log as one file image, header included */
  toBytes(): Uint8Array {
    const out = new Uint8Array(RAW_LOG_MAGIC.length + this.bytes);
    out.set(RAW_LOG_MAGIC, 0);
    let o = RAW_LOG_MAGIC.length;
    this.blocks.forEach((b, i) => {
      const part = i === this.blocks.length - 1 ? b.subarray(0, this.used) : b;
      out.set(part, o);
      o += part.length;
    });
    return out;
  }
}

export type DecodedRawLog = {
  log: TrackerLog;
  timeSync: AppTimeSync[];
  meta: Record<string, unknown>;
  records: number;
  /** true when the file ends part-way through a record (the app died mid-write); what came before is kept */
  truncated: boolean;
};

/**
 * Rebuilds a walk's log from raw-log bytes (a RawLog image or the file saved during the walk).
 * Never throws: it stops at the first cut or unreadable record and returns what it has.
 */
export function decodeRawLog(bytes: Uint8Array, opts: { keepSamples?: boolean } = {}): DecodedRawLog {
  const log = emptyLog();
  const out: DecodedRawLog = { log, timeSync: [], meta: {}, records: 0, truncated: false };
  let o = 0;
  if (bytes.length >= 4 && RAW_LOG_MAGIC.every((b, i) => bytes[i] === b)) o = 4;
  else if (bytes.length) {
    out.truncated = true;
    return out;
  }
  while (o < bytes.length) {
    if (o + 3 > bytes.length) {
      out.truncated = true;
      break;
    }
    const kind = bytes[o];
    const len = bytes[o + 1] | (bytes[o + 2] << 8);
    if (o + 3 + len > bytes.length) {
      out.truncated = true;
      break;
    }
    const payload = bytes.subarray(o + 3, o + 3 + len);
    o += 3 + len;
    out.records++;
    if (kind === RawKind.Data || kind === RawKind.Control || kind === RawKind.Status) {
      addMessage(log, decodeMessage(payload), opts.keepSamples ?? true);
    } else if (kind === RawKind.TimeSync && len >= 22) {
      const v = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
      out.timeSync.push({ token: v.getUint32(0, true), sentMs: v.getFloat64(4, true), receivedMs: v.getFloat64(12, true), boot: v.getUint16(20, true) });
    } else if (kind === RawKind.Meta) {
      try {
        Object.assign(out.meta, JSON.parse(String.fromCharCode(...payload)));
      } catch {
        // a broken note must not cost the walk
      }
    }
  }
  return out;
}
