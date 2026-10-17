// SPDX-License-Identifier: MIT
import { BROWSER_KERNEL_SHA256 } from "./processing-id.mjs";
import { BROWSER_GAUGE_PROTOCOL } from "./protocol.mjs";
import type { CameraObservationSource } from "../camera-observations";
import type { BrowserGaugeController, BrowserGaugeOptions, BrowserGaugeSourceReference, BrowserGaugeState, BrowserGaugeWorker } from "./types";

const MAX_AGE_MS = 1000, ACK_TIMEOUT_MS = 8000;
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Geometry and opaque plan confirmations live exclusively in a browser Worker. */
export function createBrowserGaugeController(options: BrowserGaugeOptions): BrowserGaugeController {
  const heldOwner = JSON.stringify(options.owner), schedule = options.schedule ?? setTimeout, cancel = options.cancel ?? clearTimeout;
  let worker: BrowserGaugeWorker | null = null, source: CameraObservationSource | null = null;
  let pending: { id: string; op: string; revision: number } | null = null, timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false, serial = 0, generation = 0, controlRevision = 0, latestCallback = -1, latestReceipt = -1, deliveredCallback = -1, deliveredReceipt = -1;
  let lastNow: number | null = null;
  let level: string | null = null, sentLevel: string | null | undefined, resetPending = false;
  let view: BrowserGaugeState = { state: "off", reason: "camera-not-started", canConfirmCurrent: false, currentSource: null,
    point: null, anchorCount: 0, registrationStatus: "unknown", droppedWhileBusy: 0, staleResults: 0 };
  function current() {
    try { return !closed && options.isCurrent() && JSON.stringify(options.owner) === heldOwner; }
    catch { return false; }
  }
  function now() {
    let value: number;
    try { value = options.nowPerformance(); } catch { withdraw("browser-owner-clock-invalid"); return null; }
    if (!Number.isFinite(value) || value < 0 || lastNow !== null && value < lastNow) { withdraw("browser-owner-clock-invalid"); return null; }
    lastNow = value; return value;
  }
  function publish(patch: Partial<BrowserGaugeState>) { view = Object.freeze({ ...view, ...patch }); options.onChange(view); }
  function clearTimer() { if (timer !== null) cancel(timer); timer = null; }
  function withdraw(reason: string) {
    generation++; clearTimer(); worker?.terminate(); worker = null; source = null; pending = null; sentLevel = undefined;
    publish({ state: "withdrawn", reason, canConfirmCurrent: false, currentSource: null, point: null, anchorCount: 0, registrationStatus: "unknown" });
  }
  function send(op: string, body: Record<string, unknown>) {
    if (!current() || !worker || pending) return false;
    const id = `${options.owner.ownerEpoch}:browser-command:${++serial}`;
    pending = { id, op, revision: controlRevision }; publish({ canConfirmCurrent: false, point: null, currentSource: null });
    timer = schedule(() => withdraw("browser-camera-solver-timeout"), ACK_TIMEOUT_MS);
    try { worker.postMessage({ protocol: BROWSER_GAUGE_PROTOCOL, id, op, owner: options.owner,
      processingImplementationSha256: BROWSER_KERNEL_SHA256, ...body }); }
    catch { withdraw("browser-camera-worker-message-failed"); return false; }
    return true;
  }
  function flush() {
    if (!worker || pending || !current()) return;
    if (resetPending) { resetPending = false; send("reset-registration", {}); return; }
    if (sentLevel !== level) { sentLevel = level; send("level", { level }); }
  }
  function received(value: unknown) {
    if (!current()) { withdraw("browser-camera-owner-changed"); return; }
    if (!pending || !object(value) || value.protocol !== BROWSER_GAUGE_PROTOCOL || !same(value.owner, options.owner) || value.id !== pending?.id) {
      withdraw("browser-camera-worker-response-conflict"); return;
    }
    const { op, revision } = pending; pending = null; clearTimer();
    if (value.kind === "withdrawn") { withdraw(typeof value.reason === "string" ? value.reason : "browser-camera-solver-withdrawn"); return; }
    const plan = object(value.planState) ? value.planState : null;
    const anchorCount = plan && Number.isSafeInteger(plan.anchorCount) ? Number(plan.anchorCount) : view.anchorCount;
    const registrationStatus = plan && typeof plan.registrationStatus === "string" ? plan.registrationStatus : view.registrationStatus;
    if (op === "frame") {
      if (revision !== controlRevision) {
        publish({ state: "waiting", reason: "camera-command-changed-during-frame", canConfirmCurrent: false, currentSource: null, point: null });
        flush(); return;
      }
      const at = now(); if (at === null) return;
      const reference = object(value.currentSource) ? value.currentSource as unknown as BrowserGaugeSourceReference : null;
      const fresh = reference && reference.epoch === source?.epoch && reference.callbackSequence === deliveredCallback &&
        reference.receiptPerformanceMs === deliveredReceipt && at >= deliveredReceipt && at - deliveredReceipt <= MAX_AGE_MS;
      if (!fresh) {
        publish({ state: "waiting", reason: "camera-result-no-longer-current", canConfirmCurrent: false, currentSource: null,
          point: null, staleResults: view.staleResults + 1, anchorCount, registrationStatus });
      } else {
        const projection = object(value.conditionalPlan) ? value.conditionalPlan : null;
        const point = projection && object(projection.point) ? projection.point : null;
        publish({ state: value.kind === "camera-gauge" ? "tracking" : "waiting", reason: typeof value.reason === "string" ? value.reason : "camera-position-unknown",
          canConfirmCurrent: value.canConfirmCurrent === true, currentSource: reference, point: point as BrowserGaugeState["point"], anchorCount, registrationStatus });
      }
    } else publish({ state: "waiting", reason: typeof value.reason === "string" ? value.reason : "camera-waiting-for-current-frame",
      canConfirmCurrent: false, currentSource: null, point: null, anchorCount, registrationStatus });
    flush();
  }
  return {
    captureSource(next) {
      if (!current()) return;
      if (source) withdraw("browser-camera-source-replaced");
      try {
        worker = options.createWorker?.() ?? new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
        source = next; latestCallback = -1; latestReceipt = -1; sentLevel = undefined;
        const capturedWorker = worker, capturedSource = source, capturedGeneration = ++generation;
        const active = () => !closed && worker === capturedWorker && source === capturedSource && generation === capturedGeneration;
        worker.onmessage = event => { if (active()) received(event.data); };
        worker.onerror = () => { if (active()) withdraw("browser-camera-worker-failed"); };
        const focal = Math.max(next.width, next.height);
        send("init", { source: next, model: { protocol: "walkthu-declared-ordinal-camera-model/v1", id: `uncalibrated-browser-hypothesis:${next.imageTransformId}`,
          width: next.width, height: next.height, K: [focal, 0, (next.width - 1) / 2, 0, focal, (next.height - 1) / 2, 0, 0, 1],
          axes: "software-image-x-right-y-down-z-forward", intrinsicsProvenance: "explicit-developer-intrinsics-not-measured",
          distortion: "declared-zero-unmeasured", physicalCameraAxes: "unknown" } });
      } catch { withdraw("browser-camera-worker-unavailable"); }
    },
    deliver(frame, observations) {
      if (!current()) { withdraw("browser-camera-owner-changed"); return; }
      if (!source || frame.epoch !== source.epoch || frame.frameId !== source.frameId || frame.imageTransformId !== source.imageTransformId) { withdraw("browser-camera-source-conflict"); return; }
      latestCallback = frame.callbackSequence; latestReceipt = frame.receiptClock.value;
      publish({ canConfirmCurrent: false, currentSource: null, point: null });
      if (pending) { publish({ droppedWhileBusy: view.droppedWhileBusy + 1 }); return; }
      const at = now(); if (at === null) return;
      if (!Number.isFinite(latestReceipt) || at < latestReceipt || at - latestReceipt > MAX_AGE_MS) { publish({ reason: "camera-frame-already-stale" }); return; }
      if (sentLevel !== level || resetPending) { flush(); publish({ droppedWhileBusy: view.droppedWhileBusy + 1 }); return; }
      deliveredCallback = frame.callbackSequence; deliveredReceipt = frame.receiptClock.value;
      send("frame", { frame, observations });
    },
    setPhysicalLevel(next) { if (level === next) return; controlRevision++; level = next; publish({ canConfirmCurrent: false, currentSource: null, point: null, anchorCount: 0, registrationStatus: "unknown" }); flush(); },
    confirmHere(page, fixEventId) {
      const reference = view.currentSource, at = now();
      if (at === null || !current() || pending || !view.canConfirmCurrent || !reference || reference.callbackSequence !== deliveredCallback ||
          at < reference.receiptPerformanceMs || at - reference.receiptPerformanceMs > MAX_AGE_MS) return false;
      return send("confirm", { page, fixEventId, currentSource: reference,
        parentReceiptProof: { sourceReceiptPerformanceMs: reference.receiptPerformanceMs, beforeSendPerformanceMs: at,
          maximumAgeMs: MAX_AGE_MS, authority: "parent-same-realm-receipt-age-not-acquisition" } });
    },
    resetRegistration() { controlRevision++; resetPending = true; publish({ canConfirmCurrent: false, currentSource: null, point: null, anchorCount: 0, registrationStatus: "unknown" }); flush(); },
    sourceLost: withdraw,
    invalidateCurrent(reason) {
      controlRevision++;
      latestCallback = -1; latestReceipt = -1;
      publish({ state: "waiting", reason, canConfirmCurrent: false, currentSource: null, point: null });
    },
    snapshot() {
      if (!current()) { if (!closed) withdraw("browser-camera-owner-changed"); return view; }
      const at = now(); if (at === null) return view;
      if (view.currentSource && (at < view.currentSource.receiptPerformanceMs || at - view.currentSource.receiptPerformanceMs > MAX_AGE_MS)) {
        publish({ canConfirmCurrent: false, currentSource: null, point: null, state: "waiting", reason: "camera-current-source-expired" });
      }
      return view;
    },
    close() { if (closed) return; closed = true; withdraw("browser-camera-owner-closed"); },
  };
}
