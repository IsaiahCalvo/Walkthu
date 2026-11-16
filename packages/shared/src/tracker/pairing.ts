// Pairing and start/stop for the worn tracker, written against a small Bluetooth "transport" so
// the same flow runs on the phone app (react-native-ble-plx in a development build), in tests,
// and in the web demo (a simulated tracker). iPad Safari has no Web Bluetooth, so the web app
// only ever uses the simulated transport.
import {
  Cmd,
  FragmentJoiner,
  RawKind,
  RawLog,
  addMessage,
  decodeMessage,
  decodeRawLog,
  emptyLog,
  encodeCommand,
  encodeRawRecord,
  encodeTimeSyncRecord,
  type AppTimeSync,
  type TrackerLog,
  type TrackerStatus,
} from "./protocol";

export type FoundTracker = { id: string; name: string; rssi: number; batteryPct: number | null; tracking: boolean };
export type Characteristic = "data" | "control" | "status";
export interface TrackerConnection {
  readonly id: string;
  readonly mtu: number;
  write(bytes: Uint8Array): Promise<void>;
  readStatus(): Promise<Uint8Array>;
  /**
   * Must be listening on DATA by the time connect() resolves, and must hand over anything that
   * arrived before the first callback was added. receivedMs is the app clock at the moment the
   * notification reached the app (time sync needs it before any decoding work).
   */
  onNotify(cb: (ch: Characteristic, bytes: Uint8Array, receivedMs?: number) => void): () => void;
  onDisconnect(cb: () => void): () => void;
  disconnect(): Promise<void>;
}
export interface TrackerTransport {
  /** calls back for each advert; returns a stop function */
  scan(onFound: (t: FoundTracker) => void): () => void;
  /** connects and finishes pairing (the system shows its own "Pair" prompt the first time) */
  connect(id: string): Promise<TrackerConnection>;
}

export type PairingState =
  | { step: "idle" }
  | { step: "scanning"; found: FoundTracker[] }
  | { step: "identifying"; tracker: FoundTracker }
  | { step: "pairing"; tracker: FoundTracker }
  | { step: "paired"; tracker: FoundTracker; status: TrackerStatus | null }
  | { step: "failed"; reason: string };

/** Close enough to be "the one in your hand": stronger than about -60 dBm. */
export const NEAR_RSSI = -60;

export class TrackerPairing {
  state: PairingState = { step: "idle" };
  private stopScan: (() => void) | null = null;
  private listeners = new Set<(s: PairingState) => void>();
  connection: TrackerConnection | null = null;
  constructor(private transport: TrackerTransport) {}
  subscribe(cb: (s: PairingState) => void) {
    this.listeners.add(cb);
    cb(this.state);
    return () => this.listeners.delete(cb);
  }
  private set(s: PairingState) {
    this.state = s;
    for (const l of this.listeners) l(s);
  }
  startScan() {
    const found = new Map<string, FoundTracker>();
    this.set({ step: "scanning", found: [] });
    this.stopScan = this.transport.scan((t) => {
      found.set(t.id, t);
      const list = [...found.values()].sort((a, b) => b.rssi - a.rssi);
      if (this.state.step === "scanning") this.set({ step: "scanning", found: list });
    });
  }
  /** the closest tracker, if it is clearly closest (so the app can pick it for the user) */
  closest(): FoundTracker | null {
    if (this.state.step !== "scanning") return null;
    const [a, b] = this.state.found;
    if (!a || a.rssi < NEAR_RSSI) return null;
    return !b || a.rssi - b.rssi >= 10 ? a : null;
  }
  /** connect and blink its lights so the user can see it is the right one */
  async identify(tracker: FoundTracker) {
    this.stopScan?.();
    this.set({ step: "identifying", tracker });
    try {
      this.connection = await this.transport.connect(tracker.id);
      await this.connection.write(encodeCommand(Cmd.Identify));
    } catch (e) {
      this.set({ step: "failed", reason: errText(e) });
    }
  }
  /** user said "yes, that one is blinking" */
  async confirm() {
    if (this.state.step !== "identifying" || !this.connection) return;
    const tracker = this.state.tracker;
    this.set({ step: "pairing", tracker });
    try {
      const raw = await this.connection.readStatus();
      const d = decodeMessage(raw);
      this.set({ step: "paired", tracker, status: d.type === "status" ? d.status : null });
    } catch (e) {
      this.set({ step: "failed", reason: errText(e) });
    }
  }
  async cancel() {
    this.stopScan?.();
    await this.connection?.disconnect();
    this.connection = null;
    this.set({ step: "idle" });
  }
}

function errText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

export type SessionState = "connecting" | "ready" | "tracking" | "reconnecting" | "stopped";
export type SessionOptions = {
  /** one time sync this often while connected, so the clock fit covers the whole walk; 0 turns it off */
  syncEveryMs?: number;
  /** onChange fires at most this often for data (state changes fire at once); 0 = every notification */
  changeEveryMs?: number;
  /** keep audio blocks in memory too (they always go to onRaw) */
  keepAudio?: boolean;
  /** every raw-log record as it is made, for saving to a file during the walk */
  onRaw?: (record: Uint8Array) => void;
  /**
   * Acknowledged delivery: the tracker keeps every DATA message in its flash until ack() says the
   * app has saved it, and sends again what was not acknowledged (firmware 0.3 and later; older
   * firmware ignores it). Turn it on only when something calls ack() after saving.
   */
  ackSaved?: boolean;
};
const RAW_KIND: Record<Characteristic, RawKind> = { data: RawKind.Data, control: RawKind.Control, status: RawKind.Status };
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** One walk's tracking session: time sync, start, stop, reconnect, catch-up of stored data. */
export class TrackerSession {
  /** The walk as it came off the tracker, compact. `log` decodes it on demand. */
  readonly raw = new RawLog();
  readonly timeSync: AppTimeSync[] = [];
  state: SessionState = "connecting";
  status: TrackerStatus | null = null;
  // counts, events, statuses, replies and restarts only; samples live in `raw`
  private live = emptyLog();
  private decoded: { records: number; log: TrackerLog } | null = null;
  private joiner = new FragmentJoiner();
  private token = 1;
  private pending = new Map<number, number>();
  private conn: TrackerConnection | null = null;
  private unsub: (() => void)[] = [];
  private gen = 0;
  private reconnecting: Promise<void> | null = null;
  private ensuring: Promise<void> | null = null;
  private wantTracking = false;
  private audio = false;
  private listeners = new Set<() => void>();
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private emitTimer: ReturnType<typeof setTimeout> | null = null;
  private opts: Required<Omit<SessionOptions, "onRaw">> & Pick<SessionOptions, "onRaw">;
  constructor(
    private transport: TrackerTransport,
    private deviceId: string,
    private now: () => number = () => Date.now(),
    opts: SessionOptions = {},
  ) {
    this.opts = { syncEveryMs: 30000, changeEveryMs: 250, keepAudio: true, ackSaved: false, ...opts };
  }
  /** The decoded log. Costly on a long walk (it builds every sample); use `counts` for live numbers. */
  get log(): TrackerLog {
    if (!this.decoded || this.decoded.records !== this.raw.records) {
      const log = decodeRawLog(this.raw.toBytes()).log;
      log.droppedFragments = this.joiner.dropped;
      log.missedMessages = this.joiner.missed;
      log.duplicatePackets = this.joiner.duplicates;
      this.decoded = { records: this.raw.records, log };
    }
    return this.decoded.log;
  }
  /** how many of each kind have arrived so far */
  get counts() {
    return this.live.counts!;
  }
  /** tracker restarts seen during this walk */
  get boots() {
    return this.live.boots!;
  }
  get events() {
    return this.live.events;
  }
  /** seq of the newest whole DATA message, or -1 */
  get lastDataSeq() {
    return this.joiner.lastSeq;
  }
  onChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private emit(atOnce = false) {
    const fire = () => {
      this.emitTimer = null;
      for (const l of this.listeners) l();
    };
    if (atOnce || !this.opts.changeEveryMs) {
      if (this.emitTimer) clearTimeout(this.emitTimer);
      fire();
    } else if (!this.emitTimer) this.emitTimer = setTimeout(fire, this.opts.changeEveryMs);
  }
  /** Connects (or adopts the pairing's link). If that fails it keeps trying in the background. */
  async connect(existing?: TrackerConnection) {
    try {
      await this.open(existing);
    } catch {
      this.retry();
    }
  }
  private async open(existing?: TrackerConnection) {
    const gen = ++this.gen;
    const conn = existing ?? (await this.transport.connect(this.deviceId));
    const live = () => {
      if (gen !== this.gen) throw new Error("The tracker link dropped.");
    };
    if (gen !== this.gen || this.state === "stopped") {
      void conn.disconnect().catch(() => {});
      live();
      return;
    }
    this.conn = conn;
    // Listen before anything that makes the tracker talk: it deletes stored data once sent,
    // heard or not.
    this.unsub.push(
      conn.onNotify((ch, bytes, at) => this.onNotify(gen, ch, bytes, at)),
      conn.onDisconnect(() => this.lost(gen)),
    );
    this.onNotify(gen, "status", await conn.readStatus());
    live();
    // the first Ack switches acknowledged delivery on for this connection, before any data flows
    if (this.opts.ackSaved) await conn.write(encodeCommand(Cmd.Ack));
    live();
    for (let i = 0; i < 5; i++) {
      await this.sync();
      live();
    }
    if (this.wantTracking) await this.ensureTracking();
    live();
    // the go-ahead for stored data, after the syncs so their replies do not queue behind it
    await conn.write(encodeCommand(Cmd.SendBacklog));
    live();
    if (this.state === "connecting" || this.state === "reconnecting") this.state = this.wantTracking ? "tracking" : "ready";
    this.keepSyncing();
    this.emit(true);
  }
  private keepSyncing() {
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    if (!this.opts.syncEveryMs || !this.conn || this.state === "stopped") return;
    this.syncTimer = setInterval(() => void this.sync().catch(() => {}), this.opts.syncEveryMs);
  }
  private onNotify(gen: number, ch: Characteristic, bytes: Uint8Array, at?: number) {
    const receivedMs = at ?? this.now();
    if (gen !== this.gen) return;
    const msg = ch === "data" ? this.joiner.push(bytes) : bytes;
    if (!msg) return;
    const d = decodeMessage(msg);
    this.keep(encodeRawRecord(RAW_KIND[ch], msg), d.type !== "audio" || this.opts.keepAudio);
    if (addMessage(this.live, d, false)) this.rebooted();
    if (d.type === "reply") {
      const sentMs = this.pending.get(d.reply.token);
      if (sentMs !== undefined) {
        this.pending.delete(d.reply.token);
        // tagged with the restart it belongs to: each restart needs its own clock fit
        const s: AppTimeSync = { token: d.reply.token, sentMs, receivedMs, boot: this.boots.length };
        this.timeSync.push(s);
        this.keep(encodeTimeSyncRecord(s), true);
      }
    }
    if (d.type === "status") this.status = d.status;
    this.emit();
  }
  private keep(record: Uint8Array, inMemory: boolean) {
    if (inMemory) this.raw.add(record);
    try {
      this.opts.onRaw?.(record);
    } catch {
      // saving trouble must not stop the walk
    }
  }
  /** The tracker restarted mid-walk: its clock and seq start again, and it may have come back idle. */
  private rebooted() {
    this.joiner.reset();
    if (this.wantTracking && this.conn) void this.ensureTracking().catch(() => {});
    this.emit(true);
  }
  /** Sends Start again if the walk is recording but the tracker says it is idle. */
  private ensureTracking(): Promise<void> {
    this.ensuring ??= (async () => {
      const conn = this.conn;
      if (!conn) return;
      const gen = this.gen;
      const d = decodeMessage(await conn.readStatus());
      if (gen !== this.gen || !this.wantTracking || d.type !== "status") return;
      this.status = d.status;
      if (d.status.state !== "tracking") await conn.write(encodeCommand(Cmd.Start, this.audio ? 1 : 0));
    })().finally(() => (this.ensuring = null));
    return this.ensuring;
  }
  async sync() {
    if (!this.conn) return;
    const tok = this.token++;
    const sentMs = this.now();
    for (const [t, at] of this.pending) if (sentMs - at > 10000) this.pending.delete(t);
    this.pending.set(tok, sentMs);
    await this.conn.write(encodeCommand(Cmd.TimeSync, tok));
  }
  async start(audio = false) {
    this.wantTracking = true;
    this.audio = audio;
    if (!this.conn) {
      // out of reach when the walk began: get the link back, then open() sends Start
      this.state = "reconnecting";
      this.retry();
      return;
    }
    await this.conn.write(encodeCommand(Cmd.Start, audio ? 1 : 0));
    this.state = "tracking";
    this.keepSyncing();
    this.emit(true);
  }
  async stop() {
    this.wantTracking = false;
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    try {
      await this.conn?.write(encodeCommand(Cmd.Stop));
      await this.sync();
    } catch {
      // out of reach: the walk still ends here
    }
    this.state = "stopped";
    this.emit(true);
  }
  /**
   * Tells the tracker the app has saved DATA up to this seq, so it can let go of it. Read
   * lastDataSeq before the save starts and pass it here after the save succeeds. Does nothing
   * unless ackSaved is on.
   */
  async ack(seq = this.joiner.lastSeq) {
    if (!this.opts.ackSaved || !this.conn || seq < 0) return;
    await this.conn.write(encodeCommand(Cmd.Ack, seq));
  }
  /** Lets go of the link and timers. The log stays readable. */
  async close() {
    this.state = "stopped";
    this.wantTracking = false;
    const conn = this.unlink();
    if (this.emitTimer) clearTimeout(this.emitTimer);
    this.emitTimer = null;
    await conn?.disconnect().catch(() => {});
  }
  private unlink() {
    this.gen++;
    for (const u of this.unsub.splice(0)) u();
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    const conn = this.conn;
    this.conn = null;
    return conn;
  }
  private lost(gen: number) {
    if (gen !== this.gen) return;
    this.retry();
  }
  // Single flight: a second drop while reconnecting must not start a second loop, or every
  // packet would be logged twice.
  private retry() {
    void this.unlink()?.disconnect().catch(() => {});
    if (this.state === "stopped") return;
    this.state = "reconnecting";
    this.emit(true);
    if (this.reconnecting) return;
    // the tracker keeps recording into its flash; keep trying to get back for as long as the walk runs
    this.reconnecting = (async () => {
      for (let attempt = 0; this.state === "reconnecting"; attempt++) {
        try {
          await this.open();
          return;
        } catch {
          void this.unlink()?.disconnect().catch(() => {});
          await sleep(Math.min(10000, 1000 * (attempt + 1)));
        }
      }
    })().finally(() => (this.reconnecting = null));
  }
}
