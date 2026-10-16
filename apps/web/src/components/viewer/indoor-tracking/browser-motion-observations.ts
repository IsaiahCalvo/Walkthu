import type { IndoorTrackingEvent } from "@walkthrough/shared";

type MotionAxis = { x: number | null; y: number | null; z: number | null };
type RotationAxis = { alpha: number | null; beta: number | null; gamma: number | null };
export type BrowserMotionSample = {
  timeStamp?: unknown; interval?: unknown;
  acceleration?: Partial<Record<keyof MotionAxis, unknown>> | null;
  accelerationIncludingGravity?: Partial<Record<keyof MotionAxis, unknown>> | null;
  rotationRate?: Partial<Record<keyof RotationAxis, unknown>> | null;
};
export type BrowserMotionEnvironment = {
  secureContext: boolean;
  supported: boolean;
  /** Called directly during start(), before its first await, to preserve user activation. */
  requestPermission?: () => Promise<string>;
  performanceNow(): number;
  addMotionListener(listener: (sample: BrowserMotionSample) => void): void;
  removeMotionListener(listener: (sample: BrowserMotionSample) => void): void;
  visibility?: { hidden(): boolean; addListener(listener: () => void): void; removeListener(listener: () => void): void };
};
export type BrowserMotionObservationEvent = Extract<IndoorTrackingEvent, { kind: "signal-status" }> & {
  motionObservation: {
    source: "browser-device-motion-observations-v1";
    epoch: string;
    callbackSequence: number | null;
    permission: "not-requested" | "granted" | "denied";
    sample: {
      acceleration: MotionAxis; accelerationIncludingGravity: MotionAxis;
      rotationRate: RotationAxis; interval: number | null; eventTimeStamp: number | null;
      units: { acceleration: "m/s2"; accelerationIncludingGravity: "m/s2"; rotationRate: "deg/s"; interval: "ms"; eventTimeStamp: "ms" };
      timestampOrder: "first" | "increasing" | "unchanged" | "rollback" | "invalid";
      unavailableFields: string[]; invalidFields: string[];
    } | null;
    sourceEventClock: { id: "browser-motion-event-timestamp"; epoch: string; value: number | null; unit: "ms";
      semantics: "event-timestamp-not-qualified-acquisition"; domain: "unknown";
      mappedSessionMs: null; mappingErrorMs: null } | null;
    axisFrame: "browser-device-motion-axes-physical-alignment-unqualified";
    acquisitionQualified: false; pairedNativeImuSample: null; cameraClockMapping: null;
    cameraImuExtrinsics: null; backendInput: null; backendConsumedWatermark: null;
    metricPose: null; walkingHeadingRad: null; physicalFloor: null;
  };
};
export type BrowserMotionObservationOptions = {
  nowSessionMs(): number;
  onEvent(event: BrowserMotionObservationEvent): void;
  environment?: BrowserMotionEnvironment;
};

function browserEnvironment(): BrowserMotionEnvironment {
  const browser = typeof window !== "undefined";
  const ctor = browser ? (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent : undefined;
  return {
    secureContext: browser && window.isSecureContext, supported: !!ctor,
    requestPermission: ctor?.requestPermission ? () => ctor.requestPermission!() : undefined,
    performanceNow: () => performance.now(),
    addMotionListener: listener => window.addEventListener("devicemotion", listener as EventListener),
    removeMotionListener: listener => window.removeEventListener("devicemotion", listener as EventListener),
    visibility: browser ? { hidden: () => document.hidden,
      addListener: listener => document.addEventListener("visibilitychange", listener),
      removeListener: listener => document.removeEventListener("visibilitychange", listener) } : undefined,
  };
}
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const nonnegative = (value: unknown): value is number => finite(value) && value >= 0;

/** W3C DeviceMotion raw diagnostics. No source-time pairing, rotation or estimator input is inferred. */
export function createBrowserMotionObservations(options: BrowserMotionObservationOptions) {
  const env = options.environment ?? browserEnvironment();
  const instance = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let generation = 0, sessionSequence = 0, sequence = 0;
  let starting: number | null = null;
  let permission: BrowserMotionObservationEvent["motionObservation"]["permission"] = "not-requested";
  type MotionSession = { epoch: number; session: number; ordinal: number; lastStamp: number | null;
    listener: ((sample: BrowserMotionSample) => void) | null; visibility(): void };
  let active: MotionSession | null = null;
  const epoch = (record?: MotionSession) => `${instance}:${record?.session ?? sessionSequence}:${record?.epoch ?? 0}`;
  function send(states: [BrowserMotionObservationEvent["status"], BrowserMotionObservationEvent["status"]], reasons: [string, string], record?: MotionSession,
    sample: BrowserMotionObservationEvent["motionObservation"]["sample"] = null) {
    const at = options.nowSessionMs(), receipt = env.performanceNow();
    if (!nonnegative(at) || !nonnegative(receipt)) throw new Error("motion-invalid-receipt-clock");
    const scope = epoch(record), ticket = generation;
    for (const [index, signal] of (["acceleration", "gyroscope"] as const).entries()) {
      if (ticket !== generation || (record && epoch(record) !== scope) || (sample && active !== record)) break;
      options.onEvent({ eventId: `motion-observation:${instance}:${++sequence}`, receivedSessionMs: at,
        clock: { id: "browser-performance-motion-receipt", epoch: scope, value: receipt, unit: "ms",
          semantics: "receipt-only", mappedSessionMs: null, mappingErrorMs: null },
        kind: "signal-status", signal, status: states[index], reason: reasons[index],
        motionObservation: { source: "browser-device-motion-observations-v1", epoch: scope,
          callbackSequence: sample ? record!.ordinal : null, permission,
          // Each event owns its nested sample; neither caller input nor another journal event aliases it.
          sample: sample ? { ...sample, acceleration: { ...sample.acceleration },
            accelerationIncludingGravity: { ...sample.accelerationIncludingGravity }, rotationRate: { ...sample.rotationRate },
            units: { ...sample.units }, unavailableFields: [...sample.unavailableFields], invalidFields: [...sample.invalidFields] } : null,
          sourceEventClock: sample ? { id: "browser-motion-event-timestamp", epoch: scope, value: sample.eventTimeStamp, unit: "ms",
            semantics: "event-timestamp-not-qualified-acquisition", domain: "unknown", mappedSessionMs: null, mappingErrorMs: null } : null,
          axisFrame: "browser-device-motion-axes-physical-alignment-unqualified", acquisitionQualified: false,
          pairedNativeImuSample: null, cameraClockMapping: null, cameraImuExtrinsics: null,
          backendInput: null, backendConsumedWatermark: null, metricPose: null, walkingHeadingRad: null, physicalFloor: null } });
    }
  }
  const status = (state: BrowserMotionObservationEvent["status"], reason: string, record?: MotionSession) =>
    send([state, state], [reason, reason], record);
  function detach(record: MotionSession) {
    if (record.listener) env.removeMotionListener(record.listener);
    record.listener = null;
  }
  function attach(record: MotionSession) {
    const expectedEpoch = record.epoch;
    const listener = (raw: BrowserMotionSample) => {
      if (active !== record || record.epoch !== expectedEpoch || env.visibility?.hidden()) return;
      try {
        const unavailable: string[] = [], invalid: string[] = [];
        const number = (value: unknown, name: string, positive = false): number | null => {
          if (value === null || value === undefined) { unavailable.push(name); return null; }
          if (!finite(value)) { invalid.push(name); return null; }
          if (positive && value < 0) invalid.push(name);
          return value;
        };
        const axis = <K extends string>(value: Partial<Record<K, unknown>> | null | undefined, keys: readonly K[], name: string) =>
          Object.fromEntries(keys.map(key => [key, number(value?.[key], `${name}.${key}`)])) as { [P in K]: number | null };
        const acceleration = axis(raw.acceleration, ["x", "y", "z"], "acceleration");
        const accelerationIncludingGravity = axis(raw.accelerationIncludingGravity, ["x", "y", "z"], "accelerationIncludingGravity");
        const rotationRate = axis(raw.rotationRate, ["alpha", "beta", "gamma"], "rotationRate");
        const interval = number(raw.interval, "interval", true), eventTimeStamp = number(raw.timeStamp, "timeStamp", true);
        const order = !nonnegative(eventTimeStamp) ? "invalid" : record.lastStamp === null ? "first" :
          eventTimeStamp < record.lastStamp ? "rollback" : eventTimeStamp === record.lastStamp ? "unchanged" : "increasing";
        record.ordinal++;
        if (order === "rollback") {
          // Old queued callbacks cannot append into the fresh logical epoch.
          detach(record); record.epoch++; record.lastStamp = null; attach(record);
        } else if (nonnegative(eventTimeStamp)) record.lastStamp = eventTimeStamp;
        const commonInvalid = invalid.some(name => name === "timeStamp" || name === "interval");
        const accelerations = Object.values(acceleration).every(finite) || Object.values(accelerationIncludingGravity).every(finite);
        const rotation = Object.values(rotationRate).every(finite);
        const state = (present: boolean, prefix: string): BrowserMotionObservationEvent["status"] => invalid.some(name => name.startsWith(prefix)) || commonInvalid ? "failed" :
          order === "rollback" || order === "invalid" ? "unknown" : present ? "available" : "unknown";
        const a = state(accelerations, "acceleration"), g = state(rotation, "rotationRate");
        const reason = (value: string) => order === "rollback" ? "motion-event-timestamp-rollback" :
          value === "failed" ? "motion-invalid-raw-fields" : value === "available" ? "motion-raw-readings-acquisition-unknown" : "motion-fields-or-event-time-unavailable";
        send([a, g], [reason(a), reason(g)], record, { acceleration, accelerationIncludingGravity, rotationRate,
          interval, eventTimeStamp, timestampOrder: order, unavailableFields: unavailable, invalidFields: invalid,
          units: { acceleration: "m/s2", accelerationIncludingGravity: "m/s2", rotationRate: "deg/s", interval: "ms", eventTimeStamp: "ms" } });
      } catch {
        if (active === record) { detach(record); active = null; env.visibility?.removeListener(record.visibility); status("failed", "motion-sample-read-failed", record); }
      }
    };
    record.listener = listener; env.addMotionListener(listener);
  }
  return {
    probe() {
      if (!env.secureContext) { status("unsupported", "motion-secure-context-required"); return false; }
      if (!env.supported) { status("unsupported", "motion-api-unavailable"); return false; }
      if (!active) status("unknown", "motion-explicit-start-required");
      return true;
    },
    async start(): Promise<boolean> {
      if (starting !== null || active) return false;
      if (!env.secureContext) { status("unsupported", "motion-secure-context-required"); return false; }
      if (!env.supported) { status("unsupported", "motion-api-unavailable"); return false; }
      const ticket = ++generation; starting = ticket; sessionSequence++; permission = "not-requested";
      try {
        // requestPermission must run before any await, including camera start or capability probes.
        const requested = env.requestPermission?.();
        if (requested) {
          const answer = await requested;
          if (ticket !== generation) return false;
          if (answer === "denied") { permission = "denied"; status("denied", "motion-permission-denied"); return false; }
          if (answer !== "granted") { status("failed", "motion-invalid-permission-response"); return false; }
          permission = "granted";
        }
        if (ticket !== generation) return false;
        const record: MotionSession = { session: sessionSequence, epoch: 0, ordinal: 0, lastStamp: null, listener: null,
          visibility() {
            if (active !== record) return;
            detach(record); record.epoch++; record.lastStamp = null;
            if (!env.visibility?.hidden()) attach(record);
            status("unknown", env.visibility?.hidden() ? "motion-document-hidden" : "motion-awaiting-fresh-readings", record);
          } };
        active = record; env.visibility?.addListener(record.visibility);
        if (!env.visibility?.hidden()) attach(record);
        status("unknown", env.visibility?.hidden() ? "motion-document-hidden" : "motion-awaiting-readings", record);
        return true;
      } catch (error) {
        if (ticket === generation) {
          const denied = error instanceof Error && ["NotAllowedError", "SecurityError"].includes(error.name);
          if (denied) permission = "denied";
          if (active) { detach(active); env.visibility?.removeListener(active.visibility); active = null; }
          status(denied ? "denied" : "failed", denied ? "motion-permission-denied" : "motion-start-failed");
        }
        return false;
      } finally { if (starting === ticket) starting = null; }
    },
    stop() {
      generation++; starting = null;
      if (active) { const record = active; detach(record); active = null; env.visibility?.removeListener(record.visibility); status("unknown", "motion-stopped", record); }
    },
    isRunning: () => active !== null,
  };
}
