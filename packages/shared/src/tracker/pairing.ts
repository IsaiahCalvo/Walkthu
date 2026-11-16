// Pairing and start/stop for the worn tracker, written against a small Bluetooth "transport" so
// the same flow runs on the phone app (react-native-ble-plx in a development build), in tests,
// and in the web demo (a simulated tracker). iPad Safari has no Web Bluetooth, so the web app
// only ever uses the simulated transport.
import { Cmd, FragmentJoiner, addNotification, emptyLog, encodeCommand, decodeMessage, type TrackerLog, type TrackerStatus } from "./protocol";

export type FoundTracker = { id: string; name: string; rssi: number; batteryPct: number | null; tracking: boolean };
export type Characteristic = "data" | "control" | "status";
export interface TrackerConnection {
  readonly id: string;
  readonly mtu: number;
  write(bytes: Uint8Array): Promise<void>;
  readStatus(): Promise<Uint8Array>;
  onNotify(cb: (ch: Characteristic, bytes: Uint8Array) => void): () => void;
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
/** One walk's tracking session: time sync, start, stop, reconnect, catch-up of stored data. */
export class TrackerSession {
  readonly log: TrackerLog = emptyLog();
  readonly timeSync: { token: number; sentMs: number; receivedMs: number }[] = [];
  state: SessionState = "connecting";
  status: TrackerStatus | null = null;
  private joiner = new FragmentJoiner();
  private token = 1;
  private pending = new Map<number, number>();
  private conn: TrackerConnection | null = null;
  private unsub: (() => void)[] = [];
  private wantTracking = false;
  private listeners = new Set<() => void>();
  constructor(
    private transport: TrackerTransport,
    private deviceId: string,
    private now: () => number = () => Date.now(),
  ) {}
  onChange(cb: () => void) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private emit() {
    for (const l of this.listeners) l();
  }
  async connect(existing?: TrackerConnection) {
    this.conn = existing ?? (await this.transport.connect(this.deviceId));
    this.unsub.push(
      this.conn.onNotify((ch, bytes) => this.onNotify(ch, bytes)),
      this.conn.onDisconnect(() => void this.lost()),
    );
    this.state = this.wantTracking ? "tracking" : "ready";
    for (let i = 0; i < 5; i++) await this.sync();
    if (this.wantTracking) await this.conn.write(encodeCommand(Cmd.SendBacklog));
    this.emit();
  }
  private onNotify(ch: Characteristic, bytes: Uint8Array) {
    if (ch === "control") {
      const d = decodeMessage(bytes);
      if (d.type === "reply") {
        const sent = this.pending.get(d.reply.token);
        if (sent !== undefined) this.timeSync.push({ token: d.reply.token, sentMs: sent, receivedMs: this.now() });
        this.pending.delete(d.reply.token);
      }
    }
    if (ch === "status") {
      const d = decodeMessage(bytes);
      if (d.type === "status") this.status = d.status;
    }
    addNotification(this.log, this.joiner, ch, bytes);
    this.emit();
  }
  async sync() {
    if (!this.conn) return;
    const tok = this.token++;
    this.pending.set(tok, this.now());
    await this.conn.write(encodeCommand(Cmd.TimeSync, tok));
  }
  async start(audio = false) {
    this.wantTracking = true;
    await this.conn?.write(encodeCommand(Cmd.Start, audio ? 1 : 0));
    this.state = "tracking";
    this.emit();
  }
  async stop() {
    this.wantTracking = false;
    await this.conn?.write(encodeCommand(Cmd.Stop));
    await this.sync();
    this.state = "stopped";
    this.emit();
  }
  private async lost() {
    for (const u of this.unsub.splice(0)) u();
    this.conn = null;
    if (this.state === "stopped") return;
    this.state = "reconnecting";
    this.emit();
    // the tracker keeps recording into its flash; keep trying to get back
    for (let attempt = 0; attempt < 1000 && this.state === "reconnecting"; attempt++) {
      try {
        await this.connect();
        return;
      } catch {
        await new Promise((r) => setTimeout(r, Math.min(10000, 1000 * (attempt + 1))));
      }
    }
  }
}
