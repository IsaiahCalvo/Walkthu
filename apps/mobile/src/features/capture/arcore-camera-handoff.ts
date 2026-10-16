// SPDX-License-Identifier: MIT
/** Application scope is software ownership. Only the native broker may prove hardware release. */
export type ArcoreNativeProof = Readonly<{
  kind: "camerax-camera-state-closed" | "arcore-session-close";
  sourceSessionEpoch: string; cameraBindingEpoch: string; cameraId: string; receiptElapsedRealtimeNs: string;
}> | Readonly<{
  kind: "fresh-broker-process-no-registered-camera-history";
  brokerProcessEpoch: string; receiptElapsedRealtimeNs: string; physicalCameraAbsence: null;
}>;
export type ArcoreReservation = Readonly<{
  reservationId: string;
  ownerScope: string;
  requestId: string;
  selectedCameraId: string;
  nativeProof: ArcoreNativeProof;
}>;

/** No implementation is supplied until BOTH native producers enforce this protocol.
 * A plain ARCore start(string), view unmount, unbind(), or caller assertion cannot implement it.
 */
export interface ArcoreNativeHandoff {
  readonly protocol: "native-checked-arcore-reservation-v1";
  reserve(request: Readonly<{ ownerScope: string; requestId: string }>): Promise<
    { state: "reserved"; reservation: ArcoreReservation } | { state: "unknown" | "failed"; reason: string }>;
  /** Native revalidation must bind selected CameraConfig.cameraId before Session.resume. */
  startReserved(reservation: ArcoreReservation): Promise<
    { state: "started"; sessionEpoch: string } | { state: "unknown" | "failed"; reason: string }>;
  /** Must irrevocably cancel pending resume before confirming actual native close.
   * Queued close is only 'closing'; a release cannot race into a later successful resume.
   */
  release(reservation: ArcoreReservation): Promise<{ state: "released" | "closing" | "unknown" }>;
}

export type ArcoreHandoffState = Readonly<{
  phase: "idle" | "reserving" | "starting" | "active" | "closing" | "unknown" | "failed";
  reason: string;
  generation: number;
  sessionEpoch: string | null;
}>;
const identity = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 256;
const reason = (value: unknown) => identity(value) ? value : "invalid-native-reason";
const closeState = (value: unknown) => value === "released" || value === "closing" ? value : "unknown";
const long = (value: unknown): value is string => typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) && BigInt(value) <= 9223372036854775807n;
function ownProof(value: ArcoreNativeProof | undefined, cameraId: string): ArcoreNativeProof | null {
  if (!value || !long(value.receiptElapsedRealtimeNs)) return null;
  if (value.kind === "fresh-broker-process-no-registered-camera-history") {
    if (!identity(value.brokerProcessEpoch) || value.physicalCameraAbsence !== null) return null;
    return Object.freeze({ kind: value.kind, brokerProcessEpoch: value.brokerProcessEpoch,
      receiptElapsedRealtimeNs: value.receiptElapsedRealtimeNs, physicalCameraAbsence: null });
  }
  if ((value.kind !== "camerax-camera-state-closed" && value.kind !== "arcore-session-close") ||
    !identity(value.sourceSessionEpoch) || !identity(value.cameraBindingEpoch) || value.cameraId !== cameraId) return null;
  return Object.freeze({ kind: value.kind, sourceSessionEpoch: value.sourceSessionEpoch,
    cameraBindingEpoch: value.cameraBindingEpoch, cameraId: value.cameraId, receiptElapsedRealtimeNs: value.receiptElapsedRealtimeNs });
}

/** Bounded one-flight coordinator. stop settles JS admission, not a platform permission dialog. */
export class ArcoreCameraHandoff {
  private generation = 0;
  private state: ArcoreHandoffState = Object.freeze({ phase: "idle", reason: "not-started", generation: 0, sessionEpoch: null });
  private current: { generation: number; reservation: ArcoreReservation | null; cancel(): void; release: Promise<unknown> | null; executing: boolean } | null = null;
  // A native operation is not preemptible. No second reservation while an old start/close is unresolved.
  private unsettled = false;
  constructor(private readonly scope: string, private readonly native: ArcoreNativeHandoff | null,
    private readonly onChange: (state: ArcoreHandoffState) => void = () => {}) {
    if (!identity(scope)) throw new TypeError("An owner/walkthrough scope is required");
  }
  snapshot() { return this.state; }
  private publish(phase: ArcoreHandoffState["phase"], reason: string, sessionEpoch: string | null = null) {
    this.state = Object.freeze({ phase, reason, generation: this.generation, sessionEpoch });
    this.onChange(this.state);
  }
  async start(): Promise<boolean> {
    if (this.current || this.unsettled) return false;
    if (!this.native || this.native.protocol !== "native-checked-arcore-reservation-v1") {
      this.publish("unknown", "native-cross-camera-release-proof-unavailable"); return false;
    }
    if (this.generation === Number.MAX_SAFE_INTEGER) { this.publish("failed", "generation-exhausted"); return false; }
    const generation = ++this.generation;
    let cancel!: () => void;
    const cancelled = new Promise<false>(resolve => { cancel = () => resolve(false); });
    const attempt = { generation, reservation: null as ArcoreReservation | null, cancel, release: null as Promise<unknown> | null, executing: true };
    this.current = attempt;
    this.unsettled = true;
    const owns = () => this.current === attempt;
    const release = () => {
      if (!attempt.reservation || attempt.release) return attempt.release;
      attempt.release = Promise.resolve().then(() => this.native!.release(attempt.reservation!)).then(result => {
        // Failed start remains failed/unknown even after cleanup succeeds.
        const state = closeState(result?.state);
        if (!this.current && this.generation === generation) this.publish(state === "released" ? "idle" : "unknown", `native-close-${state}`);
        return result;
      }).catch(() => { if (owns() || (!this.current && this.generation === generation)) this.publish("unknown", "native-close-failed"); });
      return attempt.release;
    };
    const execute = async (): Promise<boolean> => {
      try {
        this.publish("reserving", "awaiting-source-native-closed-proof");
        const requestId = `${generation}`;
        const reserved = await this.native!.reserve(Object.freeze({ ownerScope: this.scope, requestId }));
        if (reserved.state !== "reserved") { if (owns()) this.publish(reserved.state === "failed" ? "failed" : "unknown", reason(reserved.reason)); return false; }
        const r = reserved.reservation;
        const proof = r && ownProof(r.nativeProof, r.selectedCameraId);
        // Copy, never retain caller-owned mutable objects. These checks do not authenticate a native implementation.
        if (!r || !identity(r.reservationId) || r.ownerScope !== this.scope || r.requestId !== requestId ||
          !identity(r.selectedCameraId) || !proof) {
          if (owns()) this.publish("unknown", "malformed-native-reservation"); return false;
        }
        attempt.reservation = Object.freeze({ reservationId: r.reservationId, ownerScope: r.ownerScope, requestId: r.requestId,
          selectedCameraId: r.selectedCameraId, nativeProof: proof });
        if (!owns()) { await release(); return false; }
        this.publish("starting", "native-camera-binding-revalidation");
        const started = await this.native!.startReserved(attempt.reservation);
        if (!owns()) { await release(); return false; }
        if (started.state !== "started" || !identity(started.sessionEpoch)) {
          this.publish(started.state === "failed" ? "failed" : "unknown", started.state === "started" ? "invalid-native-session" : reason(started.reason));
          await release(); return false;
        }
        this.publish("active", "native-reservation-started", started.sessionEpoch); return true;
      } catch {
        if (owns()) this.publish("failed", "native-handoff-failed");
        await release(); return false;
      } finally {
        if (attempt.release) await attempt.release;
        attempt.executing = false;
        this.unsettled = false;
        if (owns() && this.state.phase !== "active") this.current = null;
      }
    };
    return Promise.race([execute(), cancelled]);
  }
  stop() {
    const attempt = this.current;
    if (!attempt) return;
    this.current = null;
    attempt.cancel();
    this.publish("closing", "native-release-not-yet-confirmed");
    if (attempt.reservation && !attempt.release) {
      this.unsettled = true;
      attempt.release = Promise.resolve().then(() => this.native!.release(attempt.reservation!)).then(result => {
        const state = closeState(result?.state);
        if (!this.current) this.publish(state === "released" ? "idle" : "unknown", `native-close-${state}`);
      }).catch(() => { if (!this.current) this.publish("unknown", "native-close-failed"); })
        .finally(() => { if (!attempt.executing) this.unsettled = false; });
    }
  }
}
